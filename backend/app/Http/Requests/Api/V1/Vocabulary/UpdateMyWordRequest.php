<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Foundation\Http\FormRequest;

/** PATCH /vocabulary/my-words/{id}: any subset; which fields are editable depends on the row (checked in the service). */
class UpdateMyWordRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (['term', 'pos', 'meaning', 'example', 'note'] as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = VocabularyText::clean($this->input($k));
            }
        }
        $this->merge($merge);
    }

    public function rules(): array
    {
        return [
            'term' => ['sometimes', 'string', 'min:1', 'max:120'],
            'pos' => ['sometimes', 'nullable', 'string', 'max:24', 'regex:/^[A-Za-z][A-Za-z .\-]*$/'],
            'meaning' => ['sometimes', 'string', 'min:1', 'max:1000'],
            'example' => ['sometimes', 'nullable', 'string', 'max:300'],
            'note' => ['sometimes', 'nullable', 'string', 'max:300'],
            'suspended' => ['sometimes', 'boolean'],
            // Un-flag a difficult word (VOC-15); the scheduler is the only writer that sets it.
            'leech' => ['sometimes', 'boolean', 'declined'],
        ];
    }
}
