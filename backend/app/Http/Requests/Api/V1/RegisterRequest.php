<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class RegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'name' => is_string($this->input('name')) ? trim(strip_tags($this->input('name'))) : $this->input('name'),
            'email' => is_string($this->input('email')) ? mb_strtolower(trim($this->input('email'))) : $this->input('email'),
        ]);
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'string', 'email:rfc', 'max:254', 'unique:users,email'],
            'password' => [...PasswordPolicy::rules(), 'different:email'],
            // The sign-up box for the terms of use and privacy policy.
            'accept_terms' => ['required', 'accepted'],
        ];
    }

    /** Only these keys are ever read: role/status in the body are ignored by design. */
    public function validatedInput(): array
    {
        return $this->safe()->only(['name', 'email', 'password']);
    }
}
