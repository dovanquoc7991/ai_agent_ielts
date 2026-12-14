<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use Illuminate\Foundation\Http\FormRequest;

/** POST /vocabulary/spelling/sessions/{id}/answer. The typed answer is plain text, at most 120 characters. */
class AnswerSpellingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'position' => ['required', 'integer', 'min:1', 'max:100'],
            'answer' => ['present', 'nullable', 'string', 'max:120'],
            'plays' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:50'],
            'assisted' => ['sometimes', 'nullable', 'boolean'],
            'retry' => ['sometimes', 'nullable', 'boolean'],
            'response_ms' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:3600000'],
        ];
    }
}
