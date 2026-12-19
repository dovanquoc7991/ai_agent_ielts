<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use Illuminate\Validation\Rule;

/** Up to 50 words in one call: bank words (`word_ids`) and/or words given in full (`words`, the reviewed AI drafts). */
class VocabularyStationWordsBulkRequest extends AdminRequest
{
    public const MAX_WORDS = 50;

    protected function prepareForValidation(): void
    {
        $words = $this->input('words');
        if (is_array($words)) {
            $this->merge(['words' => array_map(fn ($w) => is_array($w) ? VocabularyWordRequest::clean($w) : $w, $words)]);
        }
    }

    public function rules(): array
    {
        return [
            'word_ids' => ['required_without:words', 'nullable', 'array', 'list', 'max:'.self::MAX_WORDS],
            'word_ids.*' => ['string', 'size:26'],
            'words' => ['required_without:word_ids', 'nullable', 'array', 'list', 'max:'.self::MAX_WORDS],
            'words.*' => ['array'],
            'words.*.level' => ['nullable', 'string', Rule::in(IeltsVocabLevel::labels())],
        ] + VocabularyWordRequest::wordRules('words.*.');
    }

    /** @return list<string> */
    public function ids(): array
    {
        return $this->validated('word_ids') ?? [];
    }

    /** @return list<array<string, mixed>> */
    public function words(): array
    {
        $list = $this->validated('words') ?? [];
        ksort($list);

        return array_map(function (array $w) {
            ksort($w['examples']);

            return $w;
        }, array_values($list));
    }
}
