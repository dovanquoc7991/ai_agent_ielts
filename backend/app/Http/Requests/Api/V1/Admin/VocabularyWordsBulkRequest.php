<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use Illuminate\Validation\Rule;

/** Up to 30 words for one topic, each with its level and the fields of the single add (the reviewed AI drafts). */
class VocabularyWordsBulkRequest extends AdminRequest
{
    public const MAX_WORDS = 30;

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
            'words' => ['required', 'array', 'list', 'min:1', 'max:'.self::MAX_WORDS],
            'words.*' => ['array'],
            'words.*.level' => ['required', 'string', Rule::in(IeltsVocabLevel::labels())],
        ] + VocabularyWordRequest::wordRules('words.*.');
    }

    /** @return list<array<string, mixed>> */
    public function words(): array
    {
        $list = $this->validated('words');
        ksort($list);

        return array_map(function (array $w) {
            ksort($w['examples']);

            return $w;
        }, $list);
    }
}
