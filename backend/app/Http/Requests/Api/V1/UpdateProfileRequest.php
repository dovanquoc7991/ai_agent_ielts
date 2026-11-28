<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $data = [];
        if (is_string($this->input('name'))) {
            $data['name'] = trim(strip_tags($this->input('name')));
        }
        if (is_string($this->input('email'))) {
            $data['email'] = mb_strtolower(trim($this->input('email')));
        }
        if (is_string($this->input('phone'))) {
            $data['phone'] = trim($this->input('phone')) ?: null;
        }
        $this->merge($data);
    }

    public function emailChanged(): bool
    {
        return $this->has('email') && $this->input('email') !== $this->user()->email;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'min:2', 'max:120'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32', 'regex:/^[0-9+()\-\s.]{6,32}$/'],
            'locale' => ['sometimes', 'nullable', 'string', 'max:8', 'regex:/^[a-z]{2}(-[A-Z]{2})?$/'],
            'email' => ['sometimes', 'required', 'string', 'email:rfc', 'max:254', Rule::unique('users', 'email')->ignore($this->user()->id)],
            // Changing the email is sensitive: re-authenticate with the password.
            'current_password' => [Rule::requiredIf(fn () => $this->emailChanged()), 'nullable', 'string', 'max:255'],
        ];
    }
}
