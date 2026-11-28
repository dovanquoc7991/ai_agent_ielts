<?php

namespace App\Services\Payments;

use RuntimeException;

/** The requested provider is unknown, disabled, or blocked in this environment (e.g. test in production). */
class ProviderUnavailableException extends RuntimeException
{
    public function __construct(string $key)
    {
        parent::__construct("Payment provider [{$key}] is not available.");
    }
}
