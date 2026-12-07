<?php

namespace App\Http\Requests\Api\V1\Schedule;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /me/notifications/read: `{keys: [...]}` (max 100) or `{all: true}`. */
class MarkNotificationsReadRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'all' => ['sometimes', 'boolean'],
            'keys' => [Rule::requiredIf(fn () => ! $this->boolean('all')), 'array', 'min:1', 'max:100'],
            'keys.*' => ['string', 'max:80'],
        ];
    }
}
