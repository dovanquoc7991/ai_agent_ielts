<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** PUT /vocabulary/settings: omitted fields keep their current value. */
class SettingsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'daily_new_cards' => ['sometimes', 'integer', Rule::in(config('vocabulary.daily.new_per_day_choices'))],
            'accent' => ['sometimes', 'string', Rule::in(['en-GB', 'en-AU', 'en-US'])],
            'show_vi' => ['sometimes', 'boolean'],
            'sound' => ['sometimes', 'boolean'],
            'speech_rate' => ['sometimes', 'numeric', 'decimal:0,1', 'between:0.5,1.5'],
        ];
    }
}
