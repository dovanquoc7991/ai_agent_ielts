<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Enums\VocabWordStatus;
use App\Models\UserWord;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * A learner's saved word. Expects `word.senses` and `word.topics` loaded. The bank entry is shown only while it is
 * PUBLISHED; otherwise `word` is null and `word_available` false (VOC-32: the saved word stays, with a note).
 *
 * @mixin UserWord
 */
class UserWordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $u = $this->resource;
        $word = $u->word_id !== null && $u->word?->status === VocabWordStatus::PUBLISHED ? $u->word : null;
        $word?->setAttribute('learner_word_id', $u->public_id);

        return [
            'id' => $u->public_id,
            'kind' => $u->word_id === null ? 'custom' : 'bank',
            'term' => $u->term,
            'pos' => $u->pos === '' ? null : $u->pos,
            'meaning' => $u->word_id === null ? $u->meaning : $word?->senses->first()?->meaning_vi,
            'example' => $u->word_id === null ? $u->example : $word?->senses->first()?->example_en,
            'note' => $u->note,
            'source' => $u->source->value,
            'source_ref' => $u->source_ref === null ? null : ['attempt_id' => $u->source_ref['attempt_public_id'] ?? null,
                'question_number' => $u->source_ref['question_number'] ?? null, 'context_sentence' => $u->context_sentence],
            'state' => $u->state->value,
            'due_on' => $u->due_on?->toDateString(),
            'leech' => $u->leech,
            'suspended' => $u->suspended,
            'word_available' => $u->word_id === null || $word !== null,
            'word' => $word ? (new WordResource($word))->toArray($request) : null,
            'created_at' => $u->created_at?->toIso8601String(),
            'updated_at' => $u->updated_at?->toIso8601String(),
        ];
    }
}
