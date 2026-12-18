<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Asks the AI for topic drafts. */
class VocabularyAiTopicDraftRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'theme' => ['required', 'string', 'max:200', 'regex:/[\p{L}\p{N}]/u'],
            'count' => ['required', 'integer', 'between:1,10'],
            'language' => ['nullable', 'string', 'max:20'],
        ];
    }
}
