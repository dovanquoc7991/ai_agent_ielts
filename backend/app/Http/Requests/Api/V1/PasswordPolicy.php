<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Validation\Rules\Password;

class PasswordPolicy
{
    /** Min 10 chars, max 72 BYTES (bcrypt ignores anything after byte 72), mixed case, letter and number. */
    public static function rules(): array
    {
        return ['required', 'string', 'confirmed', 'max:72', self::maxBytes(), Password::min(10)->letters()->mixedCase()->numbers()];
    }

    /** Multi-byte characters (for example Vietnamese diacritics) count 2-4 bytes each. */
    private static function maxBytes(): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail): void {
            if (is_string($value) && strlen($value) > 72) {
                $fail('The :attribute must not be longer than 72 bytes (accented characters count as more than one).');
            }
        };
    }
}
