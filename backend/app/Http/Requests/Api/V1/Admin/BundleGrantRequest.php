<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Admin grant of a bundle to one user (by id or email). */
class BundleGrantRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'user_id' => ['required_without:email', 'prohibits:email', 'integer', 'min:1'],
            'email' => ['required_without:user_id', 'prohibits:user_id', 'email', 'max:255'],
            'expires_at' => ['sometimes', 'nullable', 'date', 'after:now', 'regex:/(Z|[+-]\d{2}:?\d{2})$/'],
        ];
    }
}
