<?php

namespace App\Services\Vocabulary;

use App\Enums\IeltsVocabLevel;
use App\Enums\PackStatus;
use App\Enums\VocabDeckStatus;
use App\Enums\VocabWordStatus;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Support\AuditLogger;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Admin side of vocabulary types (groups), packs, stations and the words of a station. A station is a system deck with a
 * `pack_id` and a `topic_id`; a removed station is archived (its words and the learners' step rows stay, so adding the topic
 * again restores it). Every write runs in a transaction that locks the pack row first and is audited. Nothing here deletes
 * a bank word or touches `user_words`: a learner keeps ONE SRS row per word however many stations hold it.
 */
class PackService
{
    public function __construct(private readonly TopicWordService $words) {}

    // --- lookups (404 when unknown) ---

    public function findGroup(string $slug): VocabGroup
    {
        return VocabGroup::query()->where('slug', $slug)->firstOrFail();
    }

    public function findPack(string $publicId): VocabPack
    {
        return VocabPack::query()->with('group')->where('public_id', $publicId)->firstOrFail();
    }

    /** An active (not removed) station of a pack. */
    public function findStation(string $publicId): VocabDeck
    {
        return $this->stationsQuery()->with(['topic', 'pack.group'])->where('public_id', $publicId)->firstOrFail();
    }

    public function findWord(string $publicId): VocabWord
    {
        return VocabWord::query()->where('public_id', $publicId)->firstOrFail();
    }

    // --- types ---

    /** @return list<array<string, mixed>> */
    public function groups(): array
    {
        return VocabGroup::query()->orderBy('position')->orderBy('id')->get()->map(fn (VocabGroup $g) => $this->groupRow($g))->all();
    }

    public function createGroup(array $data, User $actor, Request $request): array
    {
        try {
            $group = DB::transaction(function () use ($data, $actor, $request) {
                $group = VocabGroup::query()->create($data + ['position' => (int) VocabGroup::query()->max('position') + 1]);
                AuditLogger::recordFor('vocab_group.created', $group, $actor, $this->groupAudit($group), request: $request);

                return $group;
            });
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_group', ['slug' => 'A type with this slug already exists.']);
        }

        return $this->groupRow($group);
    }

    public function updateGroup(VocabGroup $group, array $data, User $actor, Request $request): array
    {
        DB::transaction(function () use ($group, $data, $actor, $request) {
            $before = $this->groupAudit($group);
            $group->update($data);
            AuditLogger::recordFor('vocab_group.updated', $group, $actor, $this->groupAudit($group), $before, $request);
        });

        return $this->groupRow($group->refresh());
    }

    // --- packs ---

    /** @return list<array<string, mixed>> the packs of a type (ARCHIVED ones only when asked), in picker order */
    public function packs(VocabGroup $group, ?PackStatus $status = null): array
    {
        $packs = $group->packs()->with('group')->when($status, fn ($q) => $q->where('status', $status->value), fn ($q) => $q)->get();
        $stats = $this->packStats($packs);

        return $packs->map(fn (VocabPack $p) => $this->packRow($p, $stats[$p->id]))->all();
    }

    public function createPack(VocabGroup $group, array $data, User $actor, Request $request): array
    {
        try {
            $pack = DB::transaction(function () use ($group, $data, $actor, $request) {
                $pack = VocabPack::query()->create($data + [
                    'group_id' => $group->id, 'status' => PackStatus::DRAFT,
                    'position' => (int) VocabPack::query()->where('group_id', $group->id)->max('position') + 1,
                ]);
                AuditLogger::recordFor('vocab_pack.created', $pack, $actor, $this->packAudit($pack), request: $request);

                return $pack;
            });
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_pack', ['slug' => 'A pack with this slug already exists in this type.']);
        }

        return $this->packRow($pack->load('group'), $this->packStats(collect([$pack]))[$pack->id]);
    }

    /** One pack with its stations and their words. `revision` changes with the stations and words. */
    public function pack(VocabPack $pack): array
    {
        $stations = $this->stations($pack);
        $stations->each->setRelation('pack', $pack);
        $words = $this->wordsOf($stations);
        $started = $this->startedByDeck($stations->pluck('id')->all());
        $also = $this->alsoIn($words->flatten(1)->pluck('word_id')->all(), $pack);
        $rows = $stations->map(fn (VocabDeck $d) => $this->stationRow($d, $started[$d->id] ?? 0) + [
            'words' => ($words[$d->id] ?? collect())->map(fn (VocabDeckWord $r) => $this->words->present($r->word) + ['position' => $r->position, 'also_in' => $also[$r->word_id] ?? []])->values()->all(),
        ]);

        return $this->packRow($pack->loadMissing('group'), $this->packStats(collect([$pack]))[$pack->id]) + [
            'revision' => md5((string) json_encode($rows->map(fn ($s) => [$s['id'], array_column($s['words'], 'id')]))),
            'checks' => $this->checks($pack, $rows->map(fn ($s) => $s['words_count'])->all()),
            'stations' => $rows->all(),
        ];
    }

    /**
     * Changes details, and `status` between DRAFT and PUBLISHED (also restores an ARCHIVED pack). Publishing needs at least
     * one station with a full session of words (422 `pack_too_small`) and publishes the active stations.
     */
    public function updatePack(VocabPack $pack, array $data, User $actor, Request $request): array
    {
        try {
            DB::transaction(function () use ($pack, $data, $actor, $request) {
                $this->lockPack($pack);
                $pack->refresh();
                $before = $this->packAudit($pack);
                if (($data['status'] ?? null) === PackStatus::PUBLISHED->value && $pack->status !== PackStatus::PUBLISHED) {
                    $this->assertPublishable($pack);
                    $this->stationsQuery()->where('pack_id', $pack->id)->update(['status' => VocabDeckStatus::PUBLISHED->value]);
                }
                $pack->update($data);
                AuditLogger::recordFor('vocab_pack.updated', $pack, $actor, $this->packAudit($pack), $before, $request);
            });
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_pack', ['slug' => 'A pack with this slug already exists in this type.']);
        }

        return $this->pack($pack->refresh());
    }

    /** DELETE of a pack: it is ARCHIVED, never removed; stations, words and learners' steps are kept. */
    public function archivePack(VocabPack $pack, User $actor, Request $request): void
    {
        DB::transaction(function () use ($pack, $actor, $request) {
            $this->lockPack($pack);
            $pack->refresh();
            $before = $this->packAudit($pack);
            $pack->update(['status' => PackStatus::ARCHIVED]);
            AuditLogger::recordFor('vocab_pack.archived', $pack, $actor, $this->packAudit($pack), $before, $request);
        });
    }

    /** @param list<string> $ids pack public ids of the type, first to last; packs not listed follow */
    public function reorderPacks(VocabGroup $group, array $ids, User $actor, Request $request): array
    {
        DB::transaction(function () use ($group, $ids, $actor, $request) {
            VocabGroup::query()->whereKey($group->id)->lockForUpdate()->first();
            $this->renumber($this->ordered($group->packs()->reorder()->orderBy('position')->orderBy('id')->get(), $ids, fn ($p) => $p->public_id, 'ids'));
            AuditLogger::recordFor('vocab_pack.reordered', $group, $actor, ['order' => $ids], request: $request);
        });

        return $this->packs($group);
    }

    // --- reusable topics ---

    /** Every topic with the number of packs that use it; `in_pack` and `removed_from_pack` relate to `$pack` when given. @return list<array<string, mixed>> */
    public function reusableTopics(?VocabPack $pack): array
    {
        $decks = VocabDeck::query()->whereNull('owner_user_id')->whereNotNull('pack_id')->whereNotNull('topic_id')->get(['topic_id', 'pack_id', 'status'])->groupBy('topic_id');

        return VocabTopic::query()->orderBy('position')->orderBy('id')->get()->map(function (VocabTopic $t) use ($decks, $pack) {
            $mine = $decks->get($t->id, collect());
            $here = $pack ? $mine->firstWhere('pack_id', $pack->id) : null;

            return ['id' => $t->slug, 'name' => $t->name_en, 'name_vi' => $t->name_vi,
                'packs_count' => $mine->where('status', '!=', VocabDeckStatus::ARCHIVED)->pluck('pack_id')->unique()->count(),
                'in_pack' => $here && $here->status !== VocabDeckStatus::ARCHIVED, 'removed_from_pack' => $here && $here->status === VocabDeckStatus::ARCHIVED];
        })->all();
    }

    /** Renames a topic everywhere; stations that carried the old name follow it. */
    public function updateTopic(VocabTopic $topic, string $nameEn, string $nameVi, User $actor, Request $request): VocabTopic
    {
        DB::transaction(function () use ($topic, $nameEn, $nameVi, $actor, $request) {
            VocabTopic::query()->whereKey($topic->id)->lockForUpdate()->first();
            $topic->refresh();
            $before = ['name' => $topic->name_en, 'name_vi' => $topic->name_vi];
            VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->where('title', $topic->name_en)->update(['title' => $nameEn]);
            VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->where('title_vi', $topic->name_vi)->update(['title_vi' => $nameVi]);
            $topic->update(['name_en' => $nameEn, 'name_vi' => $nameVi]);
            AuditLogger::recordFor('vocab_topic.updated', $topic, $actor, ['name' => $nameEn, 'name_vi' => $nameVi], $before, $request);
        });

        return $topic;
    }

    /** @throws ApiProblemException 409 topic_in_use while any station (even a removed one) uses the topic */
    public function deleteTopic(VocabTopic $topic, User $actor, Request $request): void
    {
        DB::transaction(function () use ($topic, $actor, $request) {
            VocabTopic::query()->whereKey($topic->id)->lockForUpdate()->first();
            $stations = VocabDeck::withTrashed()->whereNull('owner_user_id')->where('topic_id', $topic->id)->count();
            if ($stations > 0) {
                throw ApiProblemException::conflict('topic_in_use', 'This topic is used by a station. Remove it from every pack first.', ['stations_count' => $stations]);
            }
            DB::table('vocab_word_topic')->where('topic_id', $topic->id)->delete();
            $topic->delete();
            AuditLogger::recordFor('vocab_topic.deleted', $topic, $actor, [], ['slug' => $topic->slug, 'name' => $topic->name_en], $request);
        });
    }

    // --- stations ---

    /**
     * Puts a topic in the pack as its last station: an existing one (`$topic` is a slug) or a new one (`$topic` is
     * `{slug, name, name_vi}`). A station removed earlier is restored with its words.
     *
     * @param  string|array{slug: string, name: string, name_vi: string}  $topic
     */
    public function addStation(VocabPack $pack, string|array $topic, User $actor, Request $request): array
    {
        try {
            $deck = DB::transaction(function () use ($pack, $topic, $actor, $request) {
                $this->lockPack($pack);
                $pack->loadMissing('group');
                $model = is_array($topic) ? $this->newTopic($topic, $actor, $request) : VocabTopic::query()->where('slug', $topic)->firstOrFail();
                $deck = VocabDeck::query()->whereNull('owner_user_id')->where('pack_id', $pack->id)->where('topic_id', $model->id)->first();
                if ($deck && $deck->status !== VocabDeckStatus::ARCHIVED) {
                    throw ReasonedValidationException::reason('duplicate_station', ['topic' => 'This topic is already a station of the pack.']);
                }
                $position = (int) $this->stationsQuery()->where('pack_id', $pack->id)->max('position') + 1;
                $restored = $deck !== null;
                if ($deck) {
                    $deck->update(['status' => VocabDeckStatus::PUBLISHED, 'position' => $position]);
                } else {
                    $deck = VocabDeck::query()->create(['owner_user_id' => null, 'pack_id' => $pack->id, 'topic_id' => $model->id, 'title' => $model->name_en,
                        'status' => VocabDeckStatus::PUBLISHED, 'position' => $position, 'ielts_level' => $this->ieltsLevel($pack)?->value]);
                }
                AuditLogger::recordFor('vocab_station.added', $deck, $actor, ['pack' => $pack->public_id, 'topic' => $model->slug, 'restored' => $restored], request: $request);

                return $deck;
            });
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_station', ['topic' => 'This topic is already a station of the pack.']);
        }

        return $this->stationDetail($deck->load('topic'));
    }

    /** Pack-level title (`title`, `title_vi`; null goes back to the topic name) and/or `position` (1-based) of a station. */
    public function updateStation(VocabDeck $station, array $data, User $actor, Request $request): array
    {
        DB::transaction(function () use ($station, $data, $actor, $request) {
            $this->lockPack($station->pack);
            $station->refresh();
            $before = ['title' => $station->title, 'title_vi' => $station->title_vi, 'position' => $station->position];
            $attrs = [];
            if (array_key_exists('title', $data)) {
                $attrs['title'] = $data['title'] ?: $station->topic->name_en;
            }
            if (array_key_exists('title_vi', $data)) {
                $attrs['title_vi'] = $data['title_vi'] ?: null;
            }
            $station->update($attrs);
            if ($attrs) {
                AuditLogger::recordFor('vocab_station.renamed', $station, $actor, $attrs, $before, $request);
            }
            if (isset($data['position'])) {
                $list = $this->stationsQuery()->where('pack_id', $station->pack_id)->orderBy('position')->orderBy('id')->get()->reject(fn ($d) => $d->id === $station->id)->values();
                $list->splice(max(0, min($list->count(), $data['position'] - 1)), 0, [$station]);
                $this->renumber($list);
                AuditLogger::recordFor('vocab_station.reordered', $station, $actor, ['position' => $data['position']], ['position' => $before['position']], $request);
            }
        });

        return $this->stationDetail($station->refresh()->load('topic'));
    }

    /** @param list<string> $ids station public ids, first to last; stations not listed follow */
    public function reorderStations(VocabPack $pack, array $ids, User $actor, Request $request): array
    {
        DB::transaction(function () use ($pack, $ids, $actor, $request) {
            $this->lockPack($pack);
            $this->renumber($this->ordered($this->stations($pack, false), $ids, fn ($d) => $d->public_id, 'ids'));
            AuditLogger::recordFor('vocab_station.reordered', $pack, $actor, ['order' => $ids], request: $request);
        });

        return $this->pack($pack);
    }

    /**
     * Removes the topic from the pack: the station is archived with its words and the learners' step rows (adding the topic
     * again restores both). When learners have started it, `$confirm` must be true (409 `station_confirm_required`).
     */
    public function removeStation(VocabDeck $station, bool $confirm, User $actor, Request $request): void
    {
        DB::transaction(function () use ($station, $confirm, $actor, $request) {
            $this->lockPack($station->pack);
            $station->refresh();
            $started = $this->startedByDeck([$station->id])[$station->id] ?? 0;
            if ($started > 0 && ! $confirm) {
                throw ApiProblemException::conflict('station_confirm_required', 'Learners have started this station. Confirm to remove it.', ['learners_started' => $started]);
            }
            $station->update(['status' => VocabDeckStatus::ARCHIVED]);
            AuditLogger::recordFor('vocab_station.removed', $station, $actor, ['learners_started' => $started], ['pack' => $station->pack->public_id, 'topic' => $station->topic?->slug], $request);
        });
    }

    // --- words of a station ---

    /**
     * Attaches bank words (`$publicIds`) and/or words given in full (`$new`: attached when the bank already has that word and
     * part of speech, else created) at the end of the station. A word that lives in another station of the pack is skipped
     * as `word_in_pack`; with `$strict` it is a 409 instead and nothing is saved.
     *
     * @param  list<string>  $publicIds
     * @param  list<array<string, mixed>>  $new  a word each, plus an optional `level`
     * @return array{created: list<array<string, mixed>>, attached: list<array<string, mixed>>, skipped: list<array<string, mixed>>}
     */
    public function addWords(VocabDeck $station, array $publicIds, array $new, bool $strict, User $actor, Request $request): array
    {
        return DB::transaction(function () use ($station, $publicIds, $new, $strict, $actor, $request) {
            $this->lockPack($station->pack);
            $resolved = $this->resolve($publicIds, $new, $actor, $request);
            $inPack = $this->packWordIds($this->stations($station->pack, false));
            $created = [];
            $attached = [];
            $skipped = $resolved['skipped'];
            $position = (int) VocabDeckWord::query()->where('deck_id', $station->id)->max('position');
            foreach ($resolved['words'] as $entry) {
                [$word, $origin] = $entry;
                $where = $inPack[$word->id] ?? null;
                if ($where && $where->id === $station->id) {
                    $skipped[] = $this->skip($word, 'already_in_station', 'This word is already in the station.');
                } elseif ($where) {
                    if ($strict) {
                        throw ApiProblemException::conflict('word_in_pack', "\"{$word->headword}\" is already in station \"{$where->title}\". Move it instead.", ['station' => ['id' => $where->public_id, 'title' => $where->title]]);
                    }
                    $skipped[] = $this->skip($word, 'word_in_pack', "Already in station \"{$where->title}\".") + ['station' => ['id' => $where->public_id, 'title' => $where->title]];
                } else {
                    VocabDeckWord::query()->create(['deck_id' => $station->id, 'word_id' => $word->id, 'position' => ++$position]);
                    $inPack[$word->id] = $station;
                    if ($origin === 'created') {
                        $created[] = ['id' => $word->public_id, 'word' => $word->headword];
                    } else {
                        $attached[] = ['id' => $word->public_id, 'word' => $word->headword];
                    }
                }
            }
            AuditLogger::recordFor('vocab_station.word_added', $station, $actor, ['created' => array_column($created, 'id'), 'attached' => array_column($attached, 'id'), 'skipped' => count($skipped)], request: $request);

            return ['created' => $created, 'attached' => $attached, 'skipped' => $skipped];
        });
    }

    /** Removes the word from this station only; the bank word and every learner's row stay. */
    public function removeWord(VocabDeck $station, VocabWord $word, User $actor, Request $request): void
    {
        DB::transaction(function () use ($station, $word, $actor, $request) {
            $this->lockPack($station->pack);
            $row = $this->deckWord($station, $word);
            $row->delete();
            AuditLogger::recordFor('vocab_station.word_removed', $station, $actor, ['word' => $word->public_id, 'headword' => $word->headword], request: $request);
        });
    }

    /** Moves the word to another station of the SAME pack, at its end, in one transaction. */
    public function moveWord(VocabDeck $station, VocabWord $word, VocabDeck $target, User $actor, Request $request): void
    {
        if ($target->pack_id !== $station->pack_id || $target->id === $station->id) {
            throw ReasonedValidationException::reason('invalid_station', ['to_station' => 'Choose another station of the same pack.']);
        }
        DB::transaction(function () use ($station, $word, $target, $actor, $request) {
            $this->lockPack($station->pack);
            $row = $this->deckWord($station, $word);
            $row->update(['deck_id' => $target->id, 'position' => (int) VocabDeckWord::query()->where('deck_id', $target->id)->max('position') + 1]);
            AuditLogger::recordFor('vocab_station.word_moved', $station, $actor, ['word' => $word->public_id, 'headword' => $word->headword, 'to_station' => $target->public_id], ['from_station' => $station->public_id], $request);
        });
    }

    /** @param list<string> $ids word public ids, first to last; words not listed follow */
    public function reorderWords(VocabDeck $station, array $ids, User $actor, Request $request): void
    {
        DB::transaction(function () use ($station, $ids, $actor, $request) {
            $this->lockPack($station->pack);
            $rows = VocabDeckWord::query()->where('deck_id', $station->id)->whereNotNull('word_id')->with('word')->orderBy('position')->orderBy('id')->get();
            $this->renumber($this->ordered($rows, $ids, fn ($r) => $r->word->public_id, 'ids'));
            AuditLogger::recordFor('vocab_station.reordered', $station, $actor, ['words' => $ids], request: $request);
        });
    }

    // --- word bank picker ---

    /**
     * Published bank words for the picker. `$type` (type slug) keeps words used in that type; `$pack` adds `station` (where
     * the word already is in that pack) and, with `$notInPack`, hides those words.
     *
     * @return array{data: list<array<string, mixed>>, meta: array<string, int>}
     */
    public function bank(?string $like, ?string $type, ?VocabPack $pack, bool $notInPack, int $perPage, int $page): array
    {
        $inPack = $pack ? $this->packWordIds($this->stations($pack, false)) : [];
        $paged = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->with('senses')
            ->when($like, fn ($q) => $q->where(fn ($w) => $w->where('headword', 'like', $like)->orWhereHas('senses', fn ($s) => $s->where('meaning_vi', 'like', $like))))
            ->when($type, fn ($q) => $q->whereIn('id', VocabDeckWord::query()->select('word_id')->whereIn('deck_id', $this->stationsQuery()->select('id')
                ->whereIn('pack_id', VocabPack::query()->select('id')->whereIn('group_id', VocabGroup::query()->select('id')->where('slug', $type))))))
            ->when($pack && $notInPack, fn ($q) => $q->whereNotIn('id', array_keys($inPack)))
            ->orderBy('headword')->orderBy('id')->paginate($perPage, ['*'], 'page', $page);
        $also = $this->alsoIn($paged->pluck('id')->all(), null);

        return ['data' => $paged->getCollection()->map(function (VocabWord $w) use ($also, $inPack) {
            $where = $inPack[$w->id] ?? null;

            return $this->words->present($w) + ['also_in' => $also[$w->id] ?? [], 'station' => $where ? ['id' => $where->public_id, 'title' => $where->title] : null];
        })->all(), 'meta' => ['current_page' => $paged->currentPage(), 'per_page' => $paged->perPage(), 'total' => $paged->total(), 'last_page' => $paged->lastPage()]];
    }

    // --- distribution ---

    /**
     * Spreads the words of a pack evenly over its stations.
     *
     * `rebalance` re-splits the words that are in the chosen stations (map order, word order) into consecutive blocks whose
     * sizes differ by at most 1, the first stations taking the remainder. `append` adds `word_ids` (bank words not yet in the
     * pack) to the smallest stations first; with `words_per_station` it only reports how many stations that size would need.
     * `dry_run` writes nothing. Rebalancing a PUBLISHED pack that learners have started needs `confirm`.
     *
     * @param  array{mode: string, stations?: list<string>|null, word_ids?: list<string>|null, words_per_station?: int|null, dry_run?: bool, confirm?: bool}  $opts
     * @return array<string, mixed>
     */
    public function distribute(VocabPack $pack, array $opts, User $actor, Request $request): array
    {
        return DB::transaction(function () use ($pack, $opts, $actor, $request) {
            $this->lockPack($pack);
            $pack->refresh();
            $stations = $this->chosenStations($pack, $opts['stations'] ?? null);
            $dry = (bool) ($opts['dry_run'] ?? false);
            $started = $this->startedByPack([$pack->id])[$pack->id] ?? 0;
            $append = ($opts['mode'] ?? 'rebalance') === 'append';
            $plan = $append ? $this->planAppend($pack, $stations, $opts['word_ids'] ?? [], $opts['words_per_station'] ?? null) : $this->planRebalance($stations);
            $needsConfirm = ! $append && $pack->status === PackStatus::PUBLISHED && $started > 0 && $plan['moved'] !== [];
            $report = ['mode' => $append ? 'append' : 'rebalance', 'dry_run' => $dry, 'applied' => false, 'learners_started' => $started, 'confirm_required' => $needsConfirm] + $plan['report'];
            if ($dry || $plan['writes'] === [] || ($plan['report']['stations_needed'] ?? null) !== null) {
                return $report;
            }
            if ($needsConfirm && empty($opts['confirm'])) {
                throw ApiProblemException::conflict('rebalance_confirm_required', 'Learners have started this pack. Confirm to redistribute its words.', ['learners_started' => $started]);
            }
            $plan['writes']();
            AuditLogger::recordFor('vocab_pack.distributed', $pack, $actor, ['mode' => $report['mode'], 'moved_count' => count($plan['moved']), 'stations' => array_column($report['stations'], 'after', 'id')], request: $request);

            return ['applied' => true] + $report;
        });
    }

    /**
     * Creates or attaches the given words in the bank and appends them to the pack, spread over its stations as evenly as
     * possible (the append helper). 422 `pack_has_no_stations` without a station.
     *
     * @param  list<string>  $publicIds
     * @param  list<array<string, mixed>>  $new
     * @return array<string, mixed>
     */
    public function addWordsToPack(VocabPack $pack, array $publicIds, array $new, User $actor, Request $request): array
    {
        return DB::transaction(function () use ($pack, $publicIds, $new, $actor, $request) {
            $this->lockPack($pack);
            $stations = $this->stations($pack, false);
            if ($stations->isEmpty()) {
                throw ReasonedValidationException::reason('pack_has_no_stations', ['pack' => 'The pack has no station yet. Add a topic first.']);
            }
            $resolved = $this->resolve($publicIds, $new, $actor, $request);
            $plan = $this->planAppend($pack, $stations, array_map(fn ($e) => $e[0]->public_id, $resolved['words']), null);
            ($plan['writes'])();
            $pack->refresh();
            AuditLogger::recordFor('vocab_pack.distributed', $pack, $actor, ['mode' => 'append', 'moved_count' => count($plan['moved'])], request: $request);

            $created = array_values(array_map(fn ($e) => ['id' => $e[0]->public_id, 'word' => $e[0]->headword], array_filter($resolved['words'], fn ($e) => $e[1] === 'created')));
            $attached = array_values(array_map(fn ($e) => ['id' => $e[0]->public_id, 'word' => $e[0]->headword], array_filter($resolved['words'], fn ($e) => $e[1] === 'attached')));

            return ['created' => $created, 'attached' => $attached, 'skipped' => array_merge($resolved['skipped'], $plan['report']['skipped']), 'distribution' => ['applied' => true, 'mode' => 'append'] + $plan['report']];
        });
    }

    // --- internals: distribution ---

    /** @return array{report: array<string, mixed>, moved: list<array<string, mixed>>, writes: Closure|array} */
    private function planRebalance(Collection $stations): array
    {
        $rows = VocabDeckWord::query()->whereIn('deck_id', $stations->pluck('id'))->whereNotNull('word_id')->with('word')->orderBy('position')->orderBy('id')->get()->groupBy('deck_id');
        $flat = $stations->flatMap(fn (VocabDeck $d) => ($rows[$d->id] ?? collect())->map(fn ($r) => ['row' => $r, 'from' => $d]));
        $n = $flat->count();
        $base = intdiv($n, $stations->count());
        $extra = $n % $stations->count();
        $moved = [];
        $assign = [];
        $after = [];
        $i = 0;
        foreach ($stations->values() as $k => $d) {
            $size = $base + ($k < $extra ? 1 : 0);
            $after[$d->id] = $size;
            foreach ($flat->slice($i, $size)->values() as $pos => $item) {
                $assign[] = [$item['row'], $d, $pos + 1];
                if ($item['from']->id !== $d->id) {
                    $moved[] = ['id' => $item['row']->word->public_id, 'word' => $item['row']->word->headword, 'from_station' => $item['from']->public_id, 'to_station' => $d->public_id];
                }
            }
            $i += $size;
        }
        $report = ['words_total' => $n, 'stations' => $this->diff($stations, collect($rows)->map->count()->all(), $after), 'moved_count' => count($moved), 'moved' => $moved, 'skipped' => []];
        $writes = $moved === [] ? [] : function () use ($assign) {
            foreach ($assign as [$row, $deck, $pos]) {
                if ($row->deck_id !== $deck->id || $row->position !== $pos) {
                    $row->update(['deck_id' => $deck->id, 'position' => $pos]);
                }
            }
        };

        return ['report' => $report, 'moved' => $moved, 'writes' => $writes];
    }

    /** @param list<string> $publicIds */
    private function planAppend(VocabPack $pack, Collection $stations, array $publicIds, ?int $perStation): array
    {
        $before = VocabDeckWord::query()->whereIn('deck_id', $stations->pluck('id'))->whereNotNull('word_id')->selectRaw('deck_id, count(*) as n, max(position) as top')->groupBy('deck_id')->get()->keyBy('deck_id');
        $counts = $stations->mapWithKeys(fn ($d) => [$d->id => (int) ($before[$d->id]->n ?? 0)])->all();
        $tops = $stations->mapWithKeys(fn ($d) => [$d->id => (int) ($before[$d->id]->top ?? 0)])->all();
        $inPack = $this->packWordIds($this->stations($pack, false));
        $found = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->whereIn('public_id', $publicIds)->get()->keyBy('public_id');
        $add = [];
        $skipped = [];
        foreach (array_unique($publicIds) as $id) {
            $word = $found[$id] ?? null;
            if (! $word) {
                $skipped[] = ['id' => $id, 'word' => null, 'reason' => 'word_not_found', 'message' => 'This word is not in the bank.'];
            } elseif (isset($inPack[$word->id])) {
                $skipped[] = $this->skip($word, 'word_in_pack', "Already in station \"{$inPack[$word->id]->title}\".");
            } else {
                $add[] = $word;
            }
        }
        $needed = $perStation ? (int) ceil((array_sum($counts) + count($add)) / $perStation) : null;
        $moved = [];
        $writes = [];
        $after = $counts;
        foreach ($add as $word) {
            $target = $stations->first(fn ($d) => $after[$d->id] === min($after));
            $after[$target->id]++;
            $writes[] = [$target, $word, ++$tops[$target->id]];
            $moved[] = ['id' => $word->public_id, 'word' => $word->headword, 'from_station' => null, 'to_station' => $target->public_id];
        }

        return [
            'report' => ['words_total' => array_sum($counts) + count($add), 'stations' => $this->diff($stations, $counts, $after), 'moved_count' => count($moved), 'moved' => $moved, 'skipped' => $skipped, 'stations_needed' => $needed],
            'moved' => $moved,
            'writes' => $perStation || $writes === [] ? [] : function () use ($writes) {
                foreach ($writes as [$deck, $word, $pos]) {
                    VocabDeckWord::query()->create(['deck_id' => $deck->id, 'word_id' => $word->id, 'position' => $pos]);
                }
            },
        ];
    }

    private function diff(Collection $stations, array $before, array $after): array
    {
        return $stations->map(fn (VocabDeck $d) => ['id' => $d->public_id, 'title' => $d->title, 'before' => (int) ($before[$d->id] ?? 0), 'after' => (int) $after[$d->id],
            'change' => (int) $after[$d->id] - (int) ($before[$d->id] ?? 0)])->values()->all();
    }

    /** @param list<string>|null $ids station public ids; null = all stations. In map order. */
    private function chosenStations(VocabPack $pack, ?array $ids): Collection
    {
        $all = $this->stations($pack, false);
        if ($all->isEmpty()) {
            throw ReasonedValidationException::reason('pack_has_no_stations', ['pack' => 'The pack has no station yet. Add a topic first.']);
        }
        if ($ids === null) {
            return $all;
        }
        $known = $all->pluck('public_id')->all();
        if (array_diff($ids, $known) !== []) {
            throw ReasonedValidationException::reason('invalid_station', ['stations' => 'Every station must belong to this pack.']);
        }

        return $all->filter(fn ($d) => in_array($d->public_id, $ids, true))->values();
    }

    // --- internals: words ---

    /**
     * Finds the bank words for ids and creates or finds those given in full. Each word comes with its origin: `created`
     * (made now) or `attached` (already in the bank). Ids that are not published bank words are skipped.
     *
     * @return array{words: list<array{0: VocabWord, 1: string}>, skipped: list<array<string, mixed>>}
     */
    private function resolve(array $publicIds, array $new, User $actor, Request $request): array
    {
        $words = [];
        $skipped = [];
        $found = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->whereIn('public_id', $publicIds)->get()->keyBy('public_id');
        foreach (array_unique($publicIds) as $id) {
            if ($word = $found[$id] ?? null) {
                $words[$word->id] = [$word, 'attached'];
            } else {
                $skipped[] = ['id' => $id, 'word' => null, 'reason' => 'word_not_found', 'message' => 'This word is not in the bank.'];
            }
        }
        foreach (array_values($new) as $i => $data) {
            $level = isset($data['level']) ? IeltsVocabLevel::fromLabel($data['level']) : null;
            $data = array_intersect_key($data, array_flip(TopicWordService::FIELDS));
            $existing = $this->words->findByKey($data['word'], $data['part_of_speech']);
            $word = $existing ?? $this->words->createLoose($data, $level, $actor, $request);
            $words[$word->id] ??= [$word, $existing ? 'attached' : 'created'];
        }

        return ['words' => array_values($words), 'skipped' => $skipped];
    }

    private function skip(VocabWord $word, string $reason, string $message): array
    {
        return ['id' => $word->public_id, 'word' => $word->headword, 'reason' => $reason, 'message' => $message];
    }

    private function deckWord(VocabDeck $station, VocabWord $word): VocabDeckWord
    {
        return VocabDeckWord::query()->where('deck_id', $station->id)->where('word_id', $word->id)->first()
            ?? throw ApiProblemException::conflict('word_not_in_station', 'This word is not in the station.');
    }

    /** @return array<int, VocabDeck> word id => the active station of the pack that holds it */
    private function packWordIds(Collection $stations): array
    {
        $byDeck = $stations->keyBy('id');
        $out = [];
        foreach (VocabDeckWord::query()->whereIn('deck_id', $byDeck->keys())->whereNotNull('word_id')->get(['deck_id', 'word_id']) as $r) {
            $out[$r->word_id] = $byDeck[$r->deck_id];
        }

        return $out;
    }

    /** @return array<int, list<array<string, string>>> word id => the other packs that hold it */
    private function alsoIn(array $wordIds, ?VocabPack $except): array
    {
        if ($wordIds === []) {
            return [];
        }
        $rows = DB::table('vocab_deck_words as w')->join('vocab_decks as d', 'd.id', '=', 'w.deck_id')->join('vocab_packs as p', 'p.id', '=', 'd.pack_id')
            ->join('vocab_groups as g', 'g.id', '=', 'p.group_id')->whereIn('w.word_id', $wordIds)->where('d.status', '!=', VocabDeckStatus::ARCHIVED->value)
            ->whereNull('d.owner_user_id')->whereNull('d.deleted_at')->where('p.status', '!=', PackStatus::ARCHIVED->value)
            ->when($except, fn ($q) => $q->where('p.id', '!=', $except->id))
            ->get(['w.word_id', 'p.public_id', 'p.name_en', 'g.slug as type'])->unique(fn ($r) => $r->word_id.'|'.$r->public_id);
        $out = [];
        foreach ($rows as $r) {
            $out[$r->word_id][] = ['id' => $r->public_id, 'name' => $r->name_en, 'type' => $r->type];
        }

        return $out;
    }

    // --- internals: packs and stations ---

    /** Writes to one pack run one after the other. The lock must be the first statement of the transaction. */
    private function lockPack(VocabPack $pack): void
    {
        VocabPack::query()->whereKey($pack->id)->lockForUpdate()->first();
    }

    private function stationsQuery()
    {
        return VocabDeck::query()->whereNull('owner_user_id')->whereNotNull('pack_id')->where('status', '!=', VocabDeckStatus::ARCHIVED->value);
    }

    /** The active stations of a pack in map order. @return Collection<int, VocabDeck> */
    private function stations(VocabPack $pack, bool $withTopic = true): Collection
    {
        return $this->stationsQuery()->where('pack_id', $pack->id)->when($withTopic, fn ($q) => $q->with('topic'))->orderBy('position')->orderBy('id')->get();
    }

    /** @return Collection<int, Collection<int, VocabDeckWord>> the bank words of the stations, by deck id */
    private function wordsOf(Collection $stations): Collection
    {
        return VocabDeckWord::query()->whereIn('deck_id', $stations->pluck('id'))->whereNotNull('word_id')->with('word.senses')->orderBy('position')->orderBy('id')->get()->groupBy('deck_id');
    }

    private function newTopic(array $topic, User $actor, Request $request): VocabTopic
    {
        try {
            $model = VocabTopic::query()->create(['slug' => $topic['slug'], 'name_en' => $topic['name'], 'name_vi' => $topic['name_vi'], 'position' => (int) VocabTopic::query()->max('position') + 1]);
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_topic', ['topic.slug' => 'A topic with this slug already exists.']);
        }
        AuditLogger::recordFor('vocab_topic.created', $model, $actor, ['slug' => $model->slug, 'name' => $model->name_en, 'name_vi' => $model->name_vi], request: $request);

        return $model;
    }

    /** The IELTS level a station of this pack keeps in the legacy `ielts_level` column (IELTS packs only). */
    private function ieltsLevel(VocabPack $pack): ?IeltsVocabLevel
    {
        return $pack->group->slug === 'ielts' ? IeltsVocabLevel::tryFrom(strtoupper($pack->slug)) : null;
    }

    private function assertPublishable(VocabPack $pack): void
    {
        $size = (int) config('vocabulary.steps.session_words');
        $best = VocabDeckWord::query()->whereIn('deck_id', $this->stationsQuery()->where('pack_id', $pack->id)->select('id'))
            ->whereHas('word', fn ($q) => $q->where('status', VocabWordStatus::PUBLISHED->value))
            ->selectRaw('count(*) as n')->groupBy('deck_id')->get()->max('n');
        if ((int) $best < $size) {
            throw ReasonedValidationException::reason('pack_too_small', ['status' => "A pack needs at least one station with {$size} words to be published."]);
        }
    }

    /** @param list<int> $counts words per station */
    private function checks(VocabPack $pack, array $counts): array
    {
        $size = (int) config('vocabulary.steps.session_words');
        $min = (int) config('vocabulary.steps.session_min_words');

        return ['min_station_words' => $size, 'can_publish' => max([0, ...$counts]) >= $size,
            'stations_under_min' => count(array_filter($counts, fn ($c) => $c > 0 && $c < $min)),
            'empty_stations' => count(array_filter($counts, fn ($c) => $c === 0)),
            'below_target' => $pack->target_words !== null && array_sum($counts) < $pack->target_words];
    }

    /** @return array<int, array{stations: int, words: int, learners: int}> pack id => counts of its active stations */
    private function packStats(Collection $packs): array
    {
        $ids = $packs->pluck('id')->all();
        $decks = $this->stationsQuery()->whereIn('pack_id', $ids)->withCount(['deckWords as words_n' => fn ($q) => $q->whereNotNull('word_id')])->get()->groupBy('pack_id');
        $started = $this->startedByPack($ids);
        $out = [];
        foreach ($ids as $id) {
            $mine = $decks->get($id, collect());
            $out[$id] = ['stations' => $mine->count(), 'words' => (int) $mine->sum('words_n'), 'learners' => $started[$id] ?? 0];
        }

        return $out;
    }

    /** @return array<int, int> pack id => learners with a finished step in any active station */
    private function startedByPack(array $packIds): array
    {
        return DB::table('vocab_deck_steps as s')->join('vocab_decks as d', 'd.id', '=', 's.deck_id')->whereIn('d.pack_id', $packIds)
            ->where('d.status', '!=', VocabDeckStatus::ARCHIVED->value)->groupBy('d.pack_id')->selectRaw('d.pack_id as k, count(distinct s.user_id) as n')->pluck('n', 'k')
            ->map(fn ($n) => (int) $n)->all();
    }

    /** @return array<int, int> deck id => learners with a finished step in it */
    private function startedByDeck(array $deckIds): array
    {
        return DB::table('vocab_deck_steps')->whereIn('deck_id', $deckIds)->groupBy('deck_id')->selectRaw('deck_id as k, count(distinct user_id) as n')->pluck('n', 'k')
            ->map(fn ($n) => (int) $n)->all();
    }

    /** @param Collection<int, Model> $items */
    private function ordered(Collection $items, array $ids, Closure $key, string $field): Collection
    {
        $by = $items->keyBy($key);
        if (count($ids) !== count(array_unique($ids)) || array_diff($ids, $by->keys()->all()) !== []) {
            throw ReasonedValidationException::reason('invalid_order', [$field => 'The list has an unknown or repeated id.']);
        }

        return collect($ids)->map(fn ($id) => $by[$id])->concat($items->reject(fn ($m) => in_array($key($m), $ids, true)))->values();
    }

    /** Positions 1..n in the given order (only changed rows are written). */
    private function renumber(Collection $items): void
    {
        foreach ($items->values() as $i => $item) {
            if ((int) $item->position !== $i + 1) {
                $item->update(['position' => $i + 1]);
            }
        }
    }

    // --- internals: presenters ---

    private function groupRow(VocabGroup $g): array
    {
        $packs = $g->packs()->where('status', '!=', PackStatus::ARCHIVED->value)->pluck('id');
        $words = DB::table('vocab_deck_words as w')->join('vocab_decks as d', 'd.id', '=', 'w.deck_id')->whereIn('d.pack_id', $packs)
            ->where('d.status', '!=', VocabDeckStatus::ARCHIVED->value)->whereNotNull('w.word_id')->distinct()->count('w.word_id');

        return ['id' => $g->slug] + $this->groupAudit($g) + ['packs_count' => $packs->count(), 'words_count' => $words];
    }

    private function groupAudit(VocabGroup $g): array
    {
        return ['name_en' => $g->name_en, 'name_vi' => $g->name_vi, 'lead_en' => $g->lead_en, 'lead_vi' => $g->lead_vi, 'art' => $g->art, 'visible' => (bool) $g->visible, 'position' => $g->position];
    }

    /** @param array{stations: int, words: int, learners: int} $stats */
    private function packRow(VocabPack $p, array $stats): array
    {
        return ['id' => $p->public_id, 'type' => $p->group->slug] + $this->packAudit($p) + [
            'stations_count' => $stats['stations'], 'words_count' => $stats['words'],
            'learners_started' => $p->status === PackStatus::DRAFT ? 0 : $stats['learners'],
        ];
    }

    private function packAudit(VocabPack $p): array
    {
        return ['slug' => $p->slug, 'name_en' => $p->name_en, 'name_vi' => $p->name_vi, 'description_en' => $p->description_en, 'description_vi' => $p->description_vi,
            'difficulty' => $p->difficulty, 'range_label' => $p->range_label, 'target_words' => $p->target_words, 'art' => $p->art, 'status' => $p->status->value, 'position' => $p->position];
    }

    private function stationRow(VocabDeck $d, int $started): array
    {
        return ['id' => $d->public_id, 'pack' => $d->pack?->public_id, 'topic' => ['id' => $d->topic?->slug, 'name' => $d->topic?->name_en, 'name_vi' => $d->topic?->name_vi],
            'title' => $d->title, 'title_vi' => $d->title_vi, 'renamed' => $d->title !== $d->topic?->name_en || ($d->title_vi !== null && $d->title_vi !== ''),
            'position' => $d->position, 'status' => $d->status->value,
            'words_count' => (int) ($d->getAttribute('words_n') ?? $d->deckWords()->whereNotNull('word_id')->count()), 'learners_started' => $started];
    }

    private function stationDetail(VocabDeck $d): array
    {
        return $this->stationRow($d->load('pack'), $this->startedByDeck([$d->id])[$d->id] ?? 0);
    }
}
