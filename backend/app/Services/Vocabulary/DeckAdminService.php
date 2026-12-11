<?php

namespace App\Services\Vocabulary;

use App\Enums\VocabDeckStatus;
use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** System decks (owner_user_id null) curated by admins (VOC-27). Every write is audited; DELETE is a soft delete. */
class DeckAdminService
{
    public function __construct(private readonly DeckCoverService $covers) {}

    private const AUDIT_FIELDS = ['title', 'description', 'topic_id', 'level', 'status', 'position'];

    public function create(array $data, User $actor, Request $request): VocabDeck
    {
        [$data, $clean, $remove] = $this->splitCover($data);

        $result = [];

        return $this->covers->finish(function () use ($data, $clean, $remove, $actor, $request, &$result) {
            return DB::transaction(function () use ($data, $clean, $remove, $actor, $request, &$result) {
                $deck = VocabDeck::create($this->fields($data) + ['owner_user_id' => null, 'status' => VocabDeckStatus::DRAFT]);
                $result = $this->covers->apply($deck, $clean, $remove);
                AuditLogger::recordFor('vocab_deck.created', $deck, $actor, $this->snap($deck), request: $request);

                return $deck;
            });
        }, $result);
    }

    public function update(VocabDeck $deck, array $data, User $actor, Request $request): VocabDeck
    {
        [$data, $clean, $remove] = $this->splitCover($data);

        $result = [];

        return $this->covers->finish(function () use ($deck, $data, $clean, $remove, $actor, $request, &$result) {
            return DB::transaction(function () use ($deck, $data, $clean, $remove, $actor, $request, &$result) {
                $before = $this->snap($deck);
                $deck->fill($this->fields($data))->save();
                $result = $this->covers->apply($deck, $clean, $remove);
                AuditLogger::recordFor('vocab_deck.updated', $deck, $actor, $this->snap($deck), $before, $request);

                return $deck;
            });
        }, $result);
    }

    public function setStatus(VocabDeck $deck, VocabDeckStatus $to, User $actor, Request $request): VocabDeck
    {
        return DB::transaction(function () use ($deck, $to, $actor, $request) {
            $from = $deck->status;
            $deck->status = $to;
            $deck->save();
            AuditLogger::recordFor('vocab_deck.status_changed', $deck, $actor, ['status' => $to->value], ['status' => $from->value], $request);

            return $deck;
        });
    }

    public function delete(VocabDeck $deck, User $actor, Request $request): void
    {
        DB::transaction(function () use ($deck, $actor, $request) {
            $before = $this->snap($deck);
            $deck->delete();
            AuditLogger::recordFor('vocab_deck.deleted', $deck, $actor, [], $before, $request);
        });
    }

    /** Idempotent. Any bank word (any status) can be in a draft deck; learners only see PUBLISHED words. */
    public function addWord(VocabDeck $deck, VocabWord $word, User $actor, Request $request): void
    {
        DB::transaction(function () use ($deck, $word, $actor, $request) {
            $row = VocabDeckWord::query()->firstOrCreate(
                ['deck_id' => $deck->id, 'word_id' => $word->id],
                ['user_word_id' => null, 'position' => (int) VocabDeckWord::query()->where('deck_id', $deck->id)->max('position') + 1],
            );
            if ($row->wasRecentlyCreated) {
                AuditLogger::recordFor('vocab_deck.word_added', $deck, $actor, ['word' => $word->public_id], request: $request);
            }
        });
    }

    public function removeWord(VocabDeck $deck, VocabWord $word, User $actor, Request $request): void
    {
        DB::transaction(function () use ($deck, $word, $actor, $request) {
            $deleted = VocabDeckWord::query()->where('deck_id', $deck->id)->where('word_id', $word->id)->delete();
            if ($deleted) {
                AuditLogger::recordFor('vocab_deck.word_removed', $deck, $actor, [], ['word' => $word->public_id], $request);
            }
        });
    }

    /** @return array{0: array, 1: ?array, 2: bool} the fields without the cover input, the re-encoded cover, remove flag */
    private function splitCover(array $data): array
    {
        $clean = ($data['cover'] ?? null) ? $this->covers->clean($data['cover']) : null;
        $remove = (bool) ($data['remove_cover'] ?? false);
        unset($data['cover'], $data['remove_cover']);

        return [$data, $clean, $remove];
    }

    /** Topic slug in the request becomes topic_id. */
    private function fields(array $data): array
    {
        if (array_key_exists('topic', $data)) {
            $data['topic_id'] = $data['topic'] === null ? null : VocabTopic::query()->where('slug', $data['topic'])->value('id');
            unset($data['topic']);
        }
        unset($data['status']);

        return $data;
    }

    private function snap(VocabDeck $deck): array
    {
        $out = [];
        foreach ($deck->only(self::AUDIT_FIELDS) as $k => $v) {
            $out[$k] = $v instanceof \BackedEnum ? $v->value : $v;
        }

        return $out;
    }
}
