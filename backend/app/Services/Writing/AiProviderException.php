<?php

namespace App\Services\Writing;

use RuntimeException;

/**
 * A provider failure. The message is the machine code only: it must never carry essay text or raw output.
 *
 * `$detail` is admin-only diagnostics (sanitized vendor message, never keys or request data). Only the two admin AI
 * settings endpoints read it; the evaluation path, logs and student responses use `$errorCode` alone.
 */
class AiProviderException extends RuntimeException
{
    /** @param array{http_status: ?int, vendor_code: ?string, message: ?string, keys_tried: int}|null $detail */
    public function __construct(public readonly string $errorCode, public readonly bool $retryable, public readonly ?array $detail = null)
    {
        parent::__construct($errorCode);
    }

    public function withKeysTried(int $count): self
    {
        return new self($this->errorCode, $this->retryable, [
            'http_status' => $this->detail['http_status'] ?? null,
            'vendor_code' => $this->detail['vendor_code'] ?? null,
            'message' => $this->detail['message'] ?? null,
            'keys_tried' => $count,
        ]);
    }
}
