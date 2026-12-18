<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Adds one API key to a provider. The key is trimmed; any non-empty string without whitespace or control characters. */
class AiSettingsKeyRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['key' => ['required', 'string', 'max:4096', 'regex:/^[^\s\p{C}]+$/u']];
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('key'))) {
            $this->merge(['key' => trim($this->input('key'))]);
        }
    }
}
