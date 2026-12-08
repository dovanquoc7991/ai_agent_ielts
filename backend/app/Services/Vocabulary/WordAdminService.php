<?php

namespace App\Services\Vocabulary;

use App\Enums\VocabWordStatus;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Support\AuditLogger;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin side of the word bank (VT-1, DRAFT): words with senses and topics, the status workflow with the publish
 * validation (architecture 1.2) and topics. Every write is audited.
 */
class WordAdminService
{
    /** Allowed status changes (VOC-31); ARCHIVED -> DRAFT reopens a word for editing. */
    private const TRANSITIONS = [
        'DRAFT' => ['IN_REVIEW'],
        'IN_REVIEW' => ['PUBLISHED', 'DRAFT'],
        'PUBLISHED' => ['ARCHIVED', 'IN_REVIEW'],
        'ARCHIVED' => ['DRAFT'],
    ];

    private const AUDIT_FIELDS = ['headword', 'pos', 'ipa_uk', 'ipa_us', 'cefr', 'band_min', 'band_max', 'frequency_rank', 'status', 'source', 'licence'];

    /**
     * @param  array<string, mixed>  $data  validated, cleaned fields; `senses` (list of sense arrays) and `topics` (slugs) optional
     */
    public function create(array $data, User $actor, Request $request): VocabWord
    {
        $word = DB::transaction(function () use ($data, $actor, $request) {
            $word = $this->persist($data, $actor);
            AuditLogger::recordFor('vocab_word.created', $word, $actor, $this->snap($word), request: $request);

            return $word;
        });

        return $this->loaded($word);
    }

    /** Creates the DRAFT word, its senses and topics. No audit: callers audit (single create) or summarise (import). */
    public function persist(array $data, ?User $actor): VocabWord
    {
        $key = VocabularyText::key($data['headword']);
        $this->assertFree($key, $data['pos']);

        $senses = $data['senses'] ?? [];
        $topics = $data['topics'] ?? [];
        unset($data['senses'], $data['topics']);

        try {
            $word = VocabWord::create($data + ['headword_key' => $key, 'status' => VocabWordStatus::DRAFT, 'created_by' => $actor?->id]);
        } catch (QueryException $e) {
            // Lost a race on unique(headword_key, pos); report as the duplicate it is, never the SQL.
            throw $this->duplicate(VocabWord::query()->where('headword_key', $key)->where('pos', $data['pos'])->first(), $e);
        }
        $this->syncSenses($word, $senses);
        $this->syncTopics($word, $topics);

        return $word;
    }

    public function update(VocabWord $word, array $data, User $actor, Request $request): VocabWord
    {
        DB::transaction(function () use ($word, $data, $actor, $request) {
            $word->load(['senses', 'topics']);
            $before = $this->snap($word);
            $senses = $data['senses'] ?? null;
            $topics = $data['topics'] ?? null;
            unset($data['senses'], $data['topics']);

            $headword = $data['headword'] ?? $word->headword;
            $pos = $data['pos'] ?? $word->pos;
            if ($headword !== $word->headword || $pos !== $word->pos) {
                $key = VocabularyText::key($headword);
                $this->assertFree($key, $pos, $word->id);
                $data['headword_key'] = $key;
            }
            $word->fill($data)->save();
            if ($senses !== null) {
                $this->syncSenses($word, $senses);
            }
            if ($topics !== null) {
                $this->syncTopics($word, $topics);
            }
            $word->unsetRelation('senses')->unsetRelation('topics')->load(['senses', 'topics']);

            // A live word must stay publishable after an edit.
            if ($word->status === VocabWordStatus::PUBLISHED) {
                $this->assertPublishable($word);
            }
            AuditLogger::recordFor('vocab_word.updated', $word, $actor, $this->snap($word), $before, $request);
        });

        return $this->loaded($word);
    }

    public function transition(VocabWord $word, VocabWordStatus $to, User $actor, Request $request): VocabWord
    {
        DB::transaction(function () use ($word, $to, $actor, $request) {
            $word->load(['senses', 'topics']);
            $from = $word->status;
            if (! in_array($to->value, self::TRANSITIONS[$from->value], true)) {
                throw ApiProblemException::conflict('invalid_transition', "A {$from->value} word cannot move to {$to->value}.");
            }
            if ($to === VocabWordStatus::PUBLISHED) {
                $this->assertPublishable($word);
                $word->reviewed_by = $actor->id;
                $word->reviewed_at = now();
            }
            $word->status = $to;
            $word->save();
            AuditLogger::recordFor('vocab_word.status_changed', $word, $actor, ['status' => $to->value], ['status' => $from->value], $request);
        });

        return $this->loaded($word);
    }

    /**
     * Publish validation (architecture 1.2). Needs `senses` and `topics` loaded.
     *
     * @return array<string, array<int, string>> field => messages; empty when publishable
     */
    public function publishErrors(VocabWord $word): array
    {
        $errors = [];
        foreach (['headword', 'pos', 'source', 'licence'] as $field) {
            if (trim((string) $word->{$field}) === '') {
                $errors[$field][] = "The {$field} is required to publish.";
            }
        }
        if ($word->senses->isEmpty()) {
            $errors['senses'][] = 'At least one sense is required to publish.';
        } else {
            foreach ($word->senses as $i => $sense) {
                if (trim((string) $sense->definition_en) === '') {
                    $errors["senses.$i.definition_en"][] = 'The English definition is required to publish.';
                }
                if (trim((string) $sense->meaning_vi) === '') {
                    $errors["senses.$i.meaning_vi"][] = 'The Vietnamese meaning is required to publish.';
                }
            }
            if ($word->senses->every(fn ($s) => trim((string) $s->example_en) === '')) {
                $errors['senses'][] = 'At least one example sentence is required to publish.';
            }
        }
        if ($word->topics->isEmpty()) {
            $errors['topics'][] = 'At least one topic is required to publish.';
        }

        return $errors;
    }

    private function assertPublishable(VocabWord $word): void
    {
        $errors = $this->publishErrors($word);
        if ($errors !== []) {
            throw ReasonedValidationException::reason('word_not_publishable', $errors);
        }
    }

    // --- Topics ---

    public function createTopic(array $data, User $actor, Request $request): VocabTopic
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $topic = VocabTopic::create($data);
            AuditLogger::recordFor('vocab_topic.created', $topic, $actor, $topic->only(['slug', 'name_en', 'name_vi', 'position']), request: $request);

            return $topic;
        });
    }

    public function updateTopic(VocabTopic $topic, array $data, User $actor, Request $request): VocabTopic
    {
        return DB::transaction(function () use ($topic, $data, $actor, $request) {
            $before = $topic->only(['slug', 'name_en', 'name_vi', 'position']);
            $topic->fill($data)->save();
            AuditLogger::recordFor('vocab_topic.updated', $topic, $actor, $topic->only(['slug', 'name_en', 'name_vi', 'position']), $before, $request);

            return $topic;
        });
    }

    public function deleteTopic(VocabTopic $topic, User $actor, Request $request): void
    {
        DB::transaction(function () use ($topic, $actor, $request) {
            if ($topic->words()->exists()) {
                throw ApiProblemException::conflict('topic_in_use', 'This topic still has words; detach them first.');
            }
            $before = $topic->only(['slug', 'name_en', 'name_vi', 'position']);
            $topic->delete();
            AuditLogger::recordFor('vocab_topic.deleted', $topic, $actor, [], $before, $request);
        });
    }

    // --- internals ---

    private function loaded(VocabWord $word): VocabWord
    {
        return $word->unsetRelation('senses')->unsetRelation('topics')->load(['senses', 'topics']);
    }

    private function assertFree(string $key, string $pos, ?int $ignoreId = null): void
    {
        $existing = VocabWord::query()->where('headword_key', $key)->where('pos', $pos)
            ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->first();
        if ($existing) {
            throw $this->duplicate($existing);
        }
    }

    private function duplicate(?VocabWord $existing, ?\Throwable $previous = null): ApiProblemException|\Throwable
    {
        if (! $existing) {
            return $previous ?? new \RuntimeException('Duplicate vocabulary word.');
        }

        return ApiProblemException::conflict('duplicate_word', 'A word with this headword and part of speech already exists.', ['data' => ['id' => $existing->public_id]]);
    }

    private function syncSenses(VocabWord $word, array $senses): void
    {
        $word->senses()->delete();
        foreach (array_values($senses) as $i => $sense) {
            $word->senses()->create($sense + ['position' => $i + 1]);
        }
    }

    /** @param array<int, string> $slugs */
    private function syncTopics(VocabWord $word, array $slugs): void
    {
        $word->topics()->sync(VocabTopic::query()->whereIn('slug', $slugs)->pluck('id')->all());
    }

    private function snap(VocabWord $word): array
    {
        $out = [];
        foreach ($word->only(self::AUDIT_FIELDS) as $k => $v) {
            $out[$k] = $v instanceof \BackedEnum ? $v->value : $v;
        }
        if ($word->relationLoaded('senses')) {
            $out['senses_count'] = $word->senses->count();
        }
        if ($word->relationLoaded('topics')) {
            $out['topics'] = $word->topics->pluck('slug')->sort()->values()->all();
        }

        return $out;
    }
}
