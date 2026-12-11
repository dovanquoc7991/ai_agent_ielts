<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Enums\SpellCategory;
use App\Enums\SpellMode;
use App\Services\Spelling\SpokenForms;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/spelling/sessions. The lab categories and the adaptive WEAK_SPOTS practice (pool kinds cannot be practised). */
class StartSpellingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'category' => ['required', 'string', Rule::in([SpellCategory::ALPHABET->value, SpellCategory::NAME->value, SpellCategory::PHONE->value, SpellCategory::ADDRESS->value,
                SpellCategory::DATE_TIME->value, SpellCategory::EMAIL_WEB->value, SpellCategory::WEAK_SPOTS->value])],
            'level' => ['required', 'integer', 'min:1', 'max:5'],
            'accent' => ['required', 'string', Rule::in(SpokenForms::ACCENTS)],
            'item_count' => ['sometimes', 'nullable', 'integer', 'min:'.(int) config('vocabulary.lab.item_count_min', 5), 'max:'.(int) config('vocabulary.lab.item_count_max', 20)],
            'mode' => ['sometimes', 'nullable', 'string', Rule::enum(SpellMode::class)],
        ];
    }
}
