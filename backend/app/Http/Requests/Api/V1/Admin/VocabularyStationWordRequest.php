<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use Illuminate\Validation\Rule;

/**
 * One call adds: a bank word (`word_id`), several (`word_ids`), or a word given in full (the fields of the vocabulary JSON,
 * optional `level`), which is created in the bank or, when the bank already has that word and part of speech, attached.
 */
class VocabularyStationWordRequest extends AdminRequest
{
    private const FIELDS = ['word', 'part_of_speech', 'ipa_uk', 'vietnamese_meaning', 'english_definition', 'examples', 'level'];

    private function byId(): bool
    {
        return $this->filled('word_id') || $this->filled('word_ids');
    }

    protected function prepareForValidation(): void
    {
        if (! $this->byId()) {
            $this->merge(VocabularyWordRequest::clean($this->all()));
        }
    }

    public function rules(): array
    {
        $rules = ['word_id' => ['nullable', 'string', 'size:26'], 'word_ids' => ['nullable', 'array', 'list', 'max:'.VocabularyStationWordsBulkRequest::MAX_WORDS], 'word_ids.*' => ['string', 'size:26']];
        if ($this->byId()) {
            return $rules + array_fill_keys(self::FIELDS, ['prohibited']);
        }

        return $rules + VocabularyWordRequest::wordRules() + ['level' => ['nullable', 'string', Rule::in(IeltsVocabLevel::labels())]];
    }

    /** @return list<string> */
    public function ids(): array
    {
        return array_values(array_filter([$this->validated('word_id'), ...($this->validated('word_ids') ?? [])]));
    }

    /** @return array<string, mixed>|null */
    public function newWord(): ?array
    {
        return $this->byId() ? null : array_intersect_key($this->validated(), array_flip(self::FIELDS));
    }
}
