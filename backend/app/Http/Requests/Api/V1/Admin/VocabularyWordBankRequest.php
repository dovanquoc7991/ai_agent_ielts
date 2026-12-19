<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Search of the word bank for the station picker: `q`, `type` (type slug), `pack` (+ `not_in_pack`), `page`, `per_page` (max 50). */
class VocabularyWordBankRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:100'],
            'type' => ['nullable', 'string', 'max:40'],
            'pack' => ['nullable', 'string', 'size:26'],
            'not_in_pack' => ['sometimes', 'boolean'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:100000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ];
    }
}
