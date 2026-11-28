<?php

namespace App\Services\Payments;

use App\Exceptions\ApiProblemException;

/** A payment/order status transition or amount check was refused. Renders as 409 (or 422 for amount mismatch). */
class PaymentConflictException extends ApiProblemException
{
    public static function invalidTransition(string $from, string $to): self
    {
        return new self(409, "A payment in status {$from} cannot move to {$to}.", 'invalid_transition');
    }

    public static function because(string $reason, string $message, int $status = 409): self
    {
        return new self($status, $message, $reason);
    }
}
