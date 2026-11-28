<?php

namespace App\Exceptions;

use Illuminate\Validation\ValidationException;

/** 422 validation failure with a machine-readable `reason` (e.g. coupon_invalid, item_unavailable). */
class ReasonedValidationException extends ValidationException implements HasApiReason
{
    private string $reason = 'invalid';

    /** @param array<string, array<int, string>|string> $messages */
    public static function reason(string $reason, array $messages): self
    {
        $e = static::withMessages($messages);
        $e->reason = $reason;

        return $e;
    }

    public function apiReason(): string
    {
        return $this->reason;
    }

    public function apiExtra(): array
    {
        return [];
    }
}
