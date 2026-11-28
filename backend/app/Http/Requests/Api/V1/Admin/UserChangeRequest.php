<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\Role;
use App\Enums\UserStatus;
use Illuminate\Validation\Rule;

/** PATCH /admin/users/{id}/status and /role. Role changes re-authenticate the acting admin with their password. */
class UserChangeRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['reason']);
    }

    public function rules(): array
    {
        if ($this->route('change') === 'role') {
            return [
                'role' => ['required', Rule::enum(Role::class)],
                'current_password' => ['required', 'string', 'current_password'],
            ];
        }

        return [
            'status' => ['required', Rule::enum(UserStatus::class)],
            'reason' => [Rule::requiredIf(fn () => $this->input('status') === UserStatus::SUSPENDED->value), 'nullable', 'string', 'min:3', 'max:500'],
        ];
    }
}
