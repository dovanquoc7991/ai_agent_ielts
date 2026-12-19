<?php

namespace App\Services\Vocabulary;

use App\Enums\IeltsVocabLevel;
use App\Enums\VocabDeckStatus;
use App\Enums\VocabWordStatus;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Support\AuditLogger;
use Closure;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The IELTS vocabulary: fixed topics (VocabularySeeder), each with one system deck per level, and the words in them.
 * Admins add, change and delete words, one by one or a whole topic as JSON; every write is audited. A word belongs to one
 * topic and level, is live at once and is unique by word and part of speech.
 *
 * A word is passed around with the keys of the vocabulary JSON: word, part_of_speech, ipa_uk, vietnamese_meaning,
 * english_definition, examples.
 */
class TopicWordService
{
    public const FIELDS = ['word', 'part_of_speech', 'ipa_uk', 'vietnamese_meaning', 'english_definition', 'examples'];

    /** Where the words come from when no source is given; the columns are required by the schema. */
    private const PROVENANCE = ['source' => 'IELTS Core Vocabulary Dataset', 'licence' => 'Not specified'];

    /** Provenance of words made in the pack editor (admin entry or AI draft, reviewed by an admin); the columns are required. */
    private const PACK_PROVENANCE = ['source' => 'Admin entry or AI draft, human reviewed', 'licence' => 'Not specified'];

    /**
     * The IELTS topics with the number of words per level. Topics that only serve stations of other types (TOEIC,
     * Conversation) are left out, so they do not pollute the IELTS topic editor; a topic that also has IELTS decks stays.
     *
     * @return list<array<string, mixed>>
     */
    public function topics(): array
    {
        $decks = VocabDeck::query()->whereNull('owner_user_id')->whereNotNull('ielts_level')->withCount('deckWords')->get()->groupBy('topic_id');
        $otherOnly = VocabDeck::query()->whereNull('owner_user_id')->whereNotNull('pack_id')->whereNull('ielts_level')->whereNotNull('topic_id')->select('topic_id');

        return VocabTopic::query()->where(fn ($q) => $q->whereNotIn('id', $otherOnly)->orWhereIn('id', $decks->keys()))
            ->orderBy('position')->orderBy('id')->get()->map(function (VocabTopic $t) use ($decks) {
                $counts = $decks->get($t->id, collect())->mapWithKeys(fn (VocabDeck $d) => [$d->ielts_level->value => (int) $d->deck_words_count]);

                return $this->head($t) + [
                    'words_count' => $counts->sum(),
                    'levels' => array_map(fn (IeltsVocabLevel $l) => $this->levelHead($l) + ['words_count' => $counts[$l->value] ?? 0], IeltsVocabLevel::cases()),
                ];
            })->all();
    }

    /** One topic with every word, in the shape of the vocabulary JSON. `revision` changes with the content. */
    public function topic(VocabTopic $topic): array
    {
        $rows = $this->rows($topic);
        $levels = array_map(fn (IeltsVocabLevel $l) => $this->levelHead($l) + [
            'words' => $rows->filter(fn ($r) => $r['level'] === $l)->map(fn ($r) => $this->present($r['word']))->values()->all(),
        ], IeltsVocabLevel::cases());

        return $this->head($topic) + ['revision' => md5((string) json_encode($levels)), 'levels' => $levels];
    }

    /** @return array<string, mixed> the word as JSON */
    public function present(VocabWord $word): array
    {
        $sense = $word->senses->first();

        return [
            'id' => $word->public_id,
            'word' => $word->headword,
            'part_of_speech' => $word->pos,
            'ipa_uk' => $word->ipa_uk,
            'vietnamese_meaning' => $sense?->meaning_vi,
            'english_definition' => $sense?->definition_en,
            'examples' => $sense?->examples ?? [],
        ];
    }

    /** @param array<string, mixed> $data a word */
    public function add(VocabTopic $topic, IeltsVocabLevel $level, array $data, ?User $actor = null, ?Request $request = null): VocabWord
    {
        return $this->write(function () use ($topic, $level, $data, $actor, $request) {
            $this->lock($topic);
            $this->assertFree($data);
            $word = $this->insert($topic, $level, $data, $actor);
            if ($actor) {
                AuditLogger::recordFor('vocab_word.created', $word, $actor, $this->snap($word, $topic, $level), request: $request);
            }

            return $word;
        }, 'word');
    }

    /**
     * Adds many words to a topic in one transaction. A word that already exists (in the bank, or earlier in the same list)
     * is skipped and reported; anything else unexpected rolls the whole batch back.
     *
     * @param  list<array<string, mixed>>  $rows  a word each, plus `level` (Basic, Fundamental, Advanced)
     * @return array{created: list<array{index: int, id: string, word: string}>, skipped: list<array{index: int, word: string, reason: string, message: string}>}
     */
    public function addMany(VocabTopic $topic, array $rows, User $actor, Request $request): array
    {
        return DB::transaction(function () use ($topic, $rows, $actor, $request) {
            $created = [];
            $skipped = [];
            foreach (array_values($rows) as $i => $row) {
                try {
                    $word = $this->add($topic, IeltsVocabLevel::fromLabel($row['level']), array_intersect_key($row, array_flip(self::FIELDS)), $actor, $request);
                    $created[] = ['index' => $i, 'id' => $word->public_id, 'word' => $word->headword];
                } catch (ReasonedValidationException $e) {
                    $skipped[] = ['index' => $i, 'word' => $row['word'], 'reason' => $e->apiReason(), 'message' => (string) collect($e->errors())->flatten()->first()];
                }
            }

            return ['created' => $created, 'skipped' => $skipped];
        });
    }

    /** Creates a topic with its three (empty) system decks, at the end of the list. Audited. */
    public function createTopic(string $slug, string $nameEn, string $nameVi, User $actor, Request $request): VocabTopic
    {
        try {
            return DB::transaction(function () use ($slug, $nameEn, $nameVi, $actor, $request) {
                $topic = VocabTopic::query()->create(['slug' => $slug, 'name_en' => $nameEn, 'name_vi' => $nameVi, 'position' => (int) VocabTopic::query()->max('position') + 1]);
                foreach (IeltsVocabLevel::cases() as $level) {
                    $this->deck($topic, $level);
                }
                AuditLogger::recordFor('vocab_topic.created', $topic, $actor, ['slug' => $slug, 'name' => $nameEn, 'name_vi' => $nameVi], request: $request);

                return $topic;
            });
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_topic', ['slug' => 'A topic with this slug already exists.']);
        }
    }

    /** @return array<string, mixed> one topic as listed by `topics()` */
    public function topicSummary(VocabTopic $topic): array
    {
        return collect($this->topics())->firstWhere('id', $topic->slug);
    }

    /** `$level` null keeps the current level; a word without a topic (pack words) has no level to move. */
    public function update(VocabWord $word, ?IeltsVocabLevel $level, array $data, User $actor, Request $request): VocabWord
    {
        // Read before the transaction: its first statement must be the lock, or it would go on seeing the older state.
        $topic = $this->topicOf($word);

        return $this->write(function () use ($topic, $word, $level, $data, $actor, $request) {
            if (! $topic) {
                return $this->updateLoose($word, $level, $data, $actor, $request);
            }
            $this->lock($topic);
            $from = $this->rows($topic)->first(fn ($r) => $r['word']->id === $word->id)
                ?? throw ApiProblemException::conflict('word_gone', 'This word no longer exists.');
            $level ??= $from['level'];
            $before = $this->snap($from['word'], $topic, $from['level']);
            $this->assertFree($data, $word->id);
            $this->renameSaved([[$from['word'], $data]]);
            $this->fill($from['word'], $level, $data);
            if ($from['level'] !== $level) {
                $this->place($topic, $level, $word, null);
            }
            AuditLogger::recordFor('vocab_word.updated', $word, $actor, $this->snap($from['word'], $topic, $level), $before, $request);

            return $from['word'];
        }, 'word');
    }

    public function delete(VocabWord $word, User $actor, Request $request): void
    {
        $topic = $this->topicOf($word);
        DB::transaction(function () use ($topic, $word, $actor, $request) {
            $topic ? $this->lock($topic) : VocabWord::query()->whereKey($word->id)->lockForUpdate()->first();
            $word = VocabWord::query()->with('senses')->find($word->id) ?? throw ApiProblemException::conflict('word_gone', 'This word no longer exists.');
            $before = $this->present($word);
            $this->remove($word);
            AuditLogger::recordFor('vocab_word.deleted', $word, $actor, [], $before, $request);
        });
    }

    /**
     * Makes the given levels of a topic hold exactly the given words, in that order. A word is recognised by its `id`, else
     * by word and part of speech; a word of these levels that is not in the list is deleted. A level that is not given stays
     * as it is. `$dryRun` only reports what would change; a save also returns the stored topic.
     *
     * @param  array<int, array{name: string, words: list<array<string, mixed>>}>  $levels
     * @return array{added: list<string>, updated: list<string>, deleted: list<string>, unchanged: int, topic?: array<string, mixed>}
     *
     * @throws ApiProblemException 409 stale: the topic changed since `$revision` was read
     * @throws ReasonedValidationException 422 duplicate_word
     */
    public function replace(VocabTopic $topic, string $revision, array $levels, bool $dryRun, User $actor, Request $request): array
    {
        $run = function () use ($topic, $revision, $levels, $dryRun, $actor, $request) {
            $this->lock($topic);
            if ($this->topic($topic)['revision'] !== $revision) {
                throw ApiProblemException::conflict('stale', 'This topic was changed in the meantime. Load it again.');
            }
            $rows = $this->rows($topic);
            $byId = $rows->keyBy(fn ($r) => $r['word']->public_id);
            $byKey = $rows->keyBy(fn ($r) => $this->keyOf($r['word']));
            $given = array_map(fn ($l) => IeltsVocabLevel::fromLabel($l['name']), $levels);

            // First find the stored word of every row: ids win, then equal words that no id has claimed.
            $plan = [];
            $seen = [];
            $errors = [];
            foreach ($levels as $li => $level) {
                foreach (array_values($level['words']) as $wi => $data) {
                    $key = $this->key($data);
                    $path = "levels.$li.words.$wi.word";
                    if (isset($seen[$key])) {
                        $errors[$path][] = "\"{$data['word']}\" is in the list twice.";
                    }
                    $seen[$key] = true;
                    $row = $byId->get($data['id'] ?? '');
                    if ($row && isset($plan['#'.$row['word']->id])) {
                        $errors["levels.$li.words.$wi.id"][] = 'This id is in the list twice.';
                    }
                    $plan[$row ? '#'.$row['word']->id : $path] = ['data' => $data, 'key' => $key, 'path' => $path, 'row' => $row, 'level' => $given[$li], 'position' => $wi + 1];
                }
            }
            if ($errors) {
                throw ReasonedValidationException::reason('duplicate_word', $errors);
            }
            $claimed = array_filter(array_map(fn ($p) => $p['row']['word']->id ?? null, $plan));
            foreach ($plan as &$p) {
                $same = $p['row'] ? null : $byKey->get($p['key']);
                if ($same && ! in_array($same['word']->id, $claimed, true)) {
                    $p['row'] = $same;
                }
            }
            unset($p);

            $kept = array_filter(array_map(fn ($p) => $p['row']['word']->id ?? null, $plan));
            $gone = $rows->filter(fn ($r) => in_array($r['level'], $given, true) && ! in_array($r['word']->id, $kept, true));
            $stay = $rows->reject(fn ($r) => in_array($r['level'], $given, true) || in_array($r['word']->id, $kept, true))
                ->map(fn ($r) => $this->keyOf($r['word']))->flip();
            $taken = $this->takenElsewhere($topic, array_column($plan, 'data'));
            foreach ($plan as $p) {
                if ($where = $taken[$p['key']] ?? ($stay->has($p['key']) ? 'another level of this topic' : null)) {
                    $errors[$p['path']][] = "\"{$p['data']['word']}\" already exists in {$where}.";
                }
            }
            if ($errors) {
                throw ReasonedValidationException::reason('duplicate_word', $errors);
            }

            $report = ['added' => [], 'updated' => [], 'deleted' => $gone->map(fn ($r) => $r['word']->headword)->values()->all(), 'unchanged' => 0];
            $write = [];
            foreach ($plan as $p) {
                if (! $p['row']) {
                    $report['added'][] = $p['data']['word'];
                } elseif ($p['row']['level'] !== $p['level'] || $this->differs($p['row']['word'], $p['data'])) {
                    $report['updated'][] = $p['data']['word'];
                    $write[$p['row']['word']->id] = [$p['row']['word'], $p['data']];
                } else {
                    $report['unchanged']++;
                }
            }
            if ($dryRun) {
                return $report;
            }

            $gone->each(fn ($r) => $this->remove($r['word']));
            $this->renameSaved(array_values($write));
            // Free the old names first, so that two words can swap theirs.
            foreach ($write as $id => [$word]) {
                $word->update(['headword_key' => '~'.$id]);
            }
            foreach ($plan as $p) {
                if (! $p['row']) {
                    $this->insert($topic, $p['level'], $p['data'], $actor, $p['position']);

                    continue;
                }
                if (isset($write[$p['row']['word']->id])) {
                    $this->fill($p['row']['word'], $p['level'], $p['data']);
                }
                $this->place($topic, $p['level'], $p['row']['word'], $p['position']);
            }
            AuditLogger::recordFor('vocab_topic.words_replaced', $topic, $actor, $report, request: $request);

            return $report + ['topic' => $this->topic($topic)];
        };

        return $this->write($run, 'levels');
    }

    /**
     * Creates a bank word that belongs to no IELTS topic (the words of pack stations). It is live at once and is not placed
     * in any deck; the caller attaches it. Learners who saved the deleted word before get the link back.
     *
     * @param  array<string, mixed>  $data  a word
     */
    public function createLoose(array $data, ?IeltsVocabLevel $level, User $actor, Request $request): VocabWord
    {
        return $this->write(function () use ($data, $level, $actor, $request) {
            $this->assertFree($data);
            $word = new VocabWord(self::PACK_PROVENANCE + ['status' => VocabWordStatus::PUBLISHED, 'created_by' => $actor->id]);
            $this->fill($word, $level, $data);
            $this->relink($word, $data);
            AuditLogger::recordFor('vocab_word.created', $word, $actor, $this->present($word), request: $request);

            return $word;
        }, 'word');
    }

    /** The bank word with this spelling and part of speech (accents and case ignored by the database), if any. */
    public function findByKey(string $word, string $pos): ?VocabWord
    {
        return VocabWord::query()->where('headword_key', VocabularyText::key($word))->where('pos', $pos)->with('senses')->first();
    }

    /** The system deck of a topic and level, created when missing. */
    public function deck(VocabTopic $topic, IeltsVocabLevel $level): VocabDeck
    {
        $order = array_search($level, IeltsVocabLevel::cases(), true);

        return VocabDeck::query()->firstOrCreate(
            ['owner_user_id' => null, 'topic_id' => $topic->id, 'ielts_level' => $level->value],
            ['title' => $topic->name_en, 'status' => VocabDeckStatus::PUBLISHED, 'position' => $topic->position * 10 + $order, 'pack_id' => $this->ieltsPackId($level)],
        );
    }

    /** The IELTS pack of a level (slug = level in lower case); null only when the packs migration has not run. */
    private function ieltsPackId(IeltsVocabLevel $level): ?int
    {
        return VocabPack::query()->where('slug', strtolower($level->value))
            ->whereHas('group', fn ($q) => $q->where('slug', 'ielts'))->value('id');
    }

    // --- internals ---

    private function head(VocabTopic $t): array
    {
        return ['id' => $t->slug, 'name' => $t->name_en, 'name_vi' => $t->name_vi];
    }

    private function levelHead(IeltsVocabLevel $l): array
    {
        return ['name' => $l->label(), 'band_range' => vsprintf('%.1f–%.1f', $l->band())];
    }

    /** Runs a save. The lock covers one topic, so another one can take the same word in the meantime. */
    private function write(Closure $save, string $field): mixed
    {
        try {
            return DB::transaction($save);
        } catch (UniqueConstraintViolationException) {
            throw ReasonedValidationException::reason('duplicate_word', [$field => 'A word with this spelling and part of speech already exists.']);
        }
    }

    /** Writes to one topic run one after the other. */
    private function lock(VocabTopic $topic): void
    {
        VocabTopic::query()->whereKey($topic->id)->lockForUpdate()->first();
    }

    private function topicOf(VocabWord $word): ?VocabTopic
    {
        return $word->topics()->first();
    }

    /** Edit of a word that has no IELTS topic: the fields change, there is no level to move. */
    private function updateLoose(VocabWord $word, ?IeltsVocabLevel $level, array $data, User $actor, Request $request): VocabWord
    {
        $word = VocabWord::query()->whereKey($word->id)->lockForUpdate()->with('senses')->first()
            ?? throw ApiProblemException::conflict('word_gone', 'This word no longer exists.');
        $before = $this->present($word);
        $this->assertFree($data, $word->id);
        $this->renameSaved([[$word, $data]]);
        $this->fill($word, $level, $data);
        AuditLogger::recordFor('vocab_word.updated', $word, $actor, $this->present($word), $before, $request);

        return $word;
    }

    /** @return Collection<int, array{word: VocabWord, level: IeltsVocabLevel}> the words of a topic in deck order */
    private function rows(VocabTopic $topic): Collection
    {
        $decks = VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->whereNotNull('ielts_level')->get()->keyBy('id');

        return VocabDeckWord::query()->whereIn('deck_id', $decks->keys())->whereNotNull('word_id')->with('word.senses')
            ->orderBy('position')->orderBy('id')->get()->toBase()
            ->map(fn (VocabDeckWord $r) => ['word' => $r->word, 'level' => $decks[$r->deck_id]->ielts_level]);
    }

    private function key(array $data): string
    {
        return $this->fold(VocabularyText::key($data['word'])).'|'.$data['part_of_speech'];
    }

    private function keyOf(VocabWord $word): string
    {
        return $this->fold($word->headword_key).'|'.$word->pos;
    }

    /** The database treats words that differ in accents only (cafe, café) as equal. */
    private function fold(string $key): string
    {
        return Str::ascii($key);
    }

    private function differs(VocabWord $word, array $data): bool
    {
        $now = $this->present($word);
        foreach (self::FIELDS as $f) {
            if (($data[$f] ?? null) !== $now[$f]) {
                return true;
            }
        }

        return false;
    }

    private function assertFree(array $data, ?int $ignoreId = null): void
    {
        $other = VocabWord::query()->where('headword_key', VocabularyText::key($data['word']))->where('pos', $data['part_of_speech'])
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->with('topics')->first();
        if ($other) {
            $where = $other->topics->first()?->name_en ?? 'the word bank';
            throw ReasonedValidationException::reason('duplicate_word', ['word' => "\"{$other->headword}\" ({$other->pos}) already exists in {$where}."]);
        }
    }

    /** @return array<string, string> "key|pos" => topic name, for the given words that live outside this topic */
    private function takenElsewhere(VocabTopic $topic, array $words): array
    {
        return VocabWord::query()->whereIn('headword_key', array_map(fn ($d) => VocabularyText::key($d['word']), $words))
            ->whereDoesntHave('topics', fn ($q) => $q->whereKey($topic->id))->with('topics')->get()
            ->mapWithKeys(fn (VocabWord $w) => [$this->keyOf($w) => $w->topics->first()?->name_en ?? 'the word bank'])->all();
    }

    private function insert(VocabTopic $topic, IeltsVocabLevel $level, array $data, ?User $actor, ?int $position = null): VocabWord
    {
        $word = new VocabWord(self::PROVENANCE + ['status' => VocabWordStatus::PUBLISHED, 'created_by' => $actor?->id]);
        $this->fill($word, $level, $data);
        $word->topics()->attach($topic->id);
        $this->place($topic, $level, $word, $position);
        $this->relink($word, $data);

        return $word;
    }

    /** Learners who had saved this word before it was deleted, and left their copy as it was, get the link back. */
    private function relink(VocabWord $word, array $data): void
    {
        DB::table('user_words')->whereNull('word_id')->where('term_key', $word->headword_key)->where('pos', $word->pos)
            ->where('meaning', $data['vietnamese_meaning'])->where('example', $data['examples'][0])
            ->update(['word_id' => $word->id, 'term' => $word->headword, 'meaning' => null, 'example' => null]);
    }

    /** Without a level the bands stay as they are (null for a new word): only IELTS levels carry a band. */
    private function fill(VocabWord $word, ?IeltsVocabLevel $level, array $data): void
    {
        $bands = $level ? array_combine(['band_min', 'band_max'], $level->band()) : [];
        $word->fill(['headword' => $data['word'], 'headword_key' => VocabularyText::key($data['word']), 'pos' => $data['part_of_speech'],
            'ipa_uk' => $data['ipa_uk'] ?? null] + $bands)->save();
        $word->senses()->updateOrCreate(['position' => 1], ['definition_en' => $data['english_definition'], 'meaning_vi' => $data['vietnamese_meaning'], 'examples' => array_values($data['examples'])]);
        $word->load('senses');
    }

    /**
     * Learners' saved copies carry the name of the word too, so they are renamed with it. A learner who already has another
     * word with the new name keeps the copy as a word of their own instead. Call before the words themselves are written.
     *
     * @param  list<array{0: VocabWord, 1: array<string, mixed>}>  $changes  the stored word and its new data
     */
    private function renameSaved(array $changes): void
    {
        $changes = array_filter($changes, fn ($c) => $c[0]->headword !== $c[1]['word'] || $c[0]->pos !== $c[1]['part_of_speech']);
        $ids = array_map(fn ($c) => $c[0]->id, $changes);
        do { // a copy that keeps its old name can be in the way of the next one
            $kept = 0;
            foreach ($changes as [$word, $data]) {
                $taken = DB::table('user_words')->where('term_key', VocabularyText::key($data['word']))->where('pos', $data['part_of_speech'])
                    ->where(fn ($q) => $q->whereNull('word_id')->orWhereNotIn('word_id', $ids))->pluck('user_id');
                $kept += $this->unlink($word, $taken->all());
            }
        } while ($kept > 0);
        foreach ($ids as $id) {
            DB::table('user_words')->where('word_id', $id)->update(['term_key' => '~'.$id]);
        }
        foreach ($changes as [$word, $data]) {
            DB::table('user_words')->where('word_id', $word->id)
                ->update(['term' => $data['word'], 'term_key' => VocabularyText::key($data['word']), 'pos' => $data['part_of_speech']]);
        }
    }

    /** Turns saved copies into the learner's own words with the text they had. @param list<int>|null $users everyone when null */
    private function unlink(VocabWord $word, ?array $users = null): int
    {
        $sense = $word->senses->first();

        return DB::table('user_words')->where('word_id', $word->id)->when($users !== null, fn ($q) => $q->whereIn('user_id', $users))
            ->update(['word_id' => null, 'meaning' => $sense?->meaning_vi, 'example' => $sense?->examples[0] ?? null]);
    }

    /** Puts the word in the deck of its topic and level (and in no other one of the topic); at the end without a position. */
    private function place(VocabTopic $topic, IeltsVocabLevel $level, VocabWord $word, ?int $position): void
    {
        $deck = $this->deck($topic, $level);
        $position ??= (int) VocabDeckWord::query()->where('deck_id', $deck->id)->max('position') + 1;
        // Only the other decks of the SAME topic: a word placed in a TOEIC or Conversation station stays there.
        VocabDeckWord::query()->where('word_id', $word->id)->where('deck_id', '!=', $deck->id)
            ->whereIn('deck_id', VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->select('id'))->delete();
        VocabDeckWord::query()->updateOrCreate(['deck_id' => $deck->id, 'word_id' => $word->id], ['position' => $position]);
    }

    /** Deletes a word. Learners who saved it keep it, with their progress and in their own decks, as a word of their own. */
    private function remove(VocabWord $word): void
    {
        $saved = DB::table('user_words')->where('word_id', $word->id)->whereNull('deleted_at')->pluck('id', 'user_id');
        $own = VocabDeckWord::query()->where('word_id', $word->id)->whereHas('deck', fn ($q) => $q->whereIn('owner_user_id', $saved->keys()))->with('deck')->get();
        foreach ($own as $row) {
            $copy = $saved[$row->deck->owner_user_id];
            if (! VocabDeckWord::query()->where('deck_id', $row->deck_id)->where('user_word_id', $copy)->exists()) {
                VocabDeckWord::query()->whereKey($row->id)->update(['word_id' => null, 'user_word_id' => $copy]);
            }
        }
        $this->unlink($word);
        $word->delete();
    }

    private function snap(VocabWord $word, VocabTopic $topic, IeltsVocabLevel $level): array
    {
        return $this->present($word) + ['topic' => $topic->slug, 'level' => $level->value];
    }
}
