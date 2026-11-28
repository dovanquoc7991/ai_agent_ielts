<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Validation\Rules\Password;

class PasswordPolicy
{
    /** Min 10 chars (bcrypt caps at 72), mixed case, letter and number. */
    public static function rules(): array
    {
        return ['required', 'string', 'confirmed', 'max:72', Password::min(10)->letters()->mixedCase()->numbers()];
    }
}
