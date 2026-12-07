<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;
use Throwable;

/** ISO 8601 date-time that carries an explicit offset (`Z` or `+hh:mm`), so an instant is never guessed (ADR-019). */
class IsoDateTime implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $ok = is_string($value)
            && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/', $value) === 1;
        if ($ok) {
            try {
                Carbon::parse($value);
            } catch (Throwable) {
                $ok = false;
            }
        }
        if (! $ok) {
            $fail('The :attribute must be an ISO 8601 date-time with a time zone offset, for example 2026-12-10T09:00:00Z.');
        }
    }
}
