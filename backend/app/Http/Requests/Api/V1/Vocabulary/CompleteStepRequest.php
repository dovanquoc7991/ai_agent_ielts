<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Enums\DeckStepKind;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/decks/{id}/steps: a finished practice session or quiz of a system deck. */
class CompleteStepRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kind' => ['required', Rule::enum(DeckStepKind::class)],
            'number' => ['required', 'integer', 'min:1', 'max:1000'],
            'total' => ['required', 'integer', 'min:1', 'max:1000'],
            'correct' => ['required', 'integer', 'min:0', 'lte:total'],
        ];
    }
}
