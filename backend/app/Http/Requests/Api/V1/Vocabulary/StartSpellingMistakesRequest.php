<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Spelling\SpokenForms;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/spelling/mistakes/sessions. */
class StartSpellingMistakesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'accent' => ['required', 'string', Rule::in(SpokenForms::ACCENTS)],
            'item_count' => ['sometimes', 'nullable', 'integer', 'min:'.(int) config('vocabulary.lab.item_count_min', 5), 'max:'.(int) config('vocabulary.lab.item_count_max', 20)],
        ];
    }
}
