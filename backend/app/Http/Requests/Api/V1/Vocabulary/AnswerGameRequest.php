<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/games/{id}/answer. The shape of `response` depends on the game and is checked by the round generator. */
class AnswerGameRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'position' => ['required', 'integer', 'min:1', 'max:100'],
            'skipped' => ['sometimes', 'nullable', 'boolean'],
            'response' => [Rule::requiredIf(! $this->boolean('skipped'))],
            'response_ms' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:3600000'],
        ];
    }
}
