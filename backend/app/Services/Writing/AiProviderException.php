<?php

namespace App\Services\Writing;

use RuntimeException;

/** A provider failure. The message is the machine code only: it must never carry essay text or raw output. */
class AiProviderException extends RuntimeException
{
    public function __construct(public readonly string $errorCode, public readonly bool $retryable)
    {
        parent::__construct($errorCode);
    }
}
