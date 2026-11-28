<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\HttpException;

/** HTTP error (typically 409) carrying a machine-readable `reason` and optional extra envelope keys. */
class ApiProblemException extends HttpException implements HasApiReason
{
    /** @param array<string, mixed> $extra */
    public function __construct(int $status, string $message, private readonly string $reason, private array $extra = [])
    {
        parent::__construct($status, $message);
    }

    public static function conflict(string $reason, string $message, array $extra = []): self
    {
        return new self(409, $message, $reason, $extra);
    }

    public function withExtra(array $extra): static
    {
        $this->extra = $extra + $this->extra;

        return $this;
    }

    public function apiReason(): string
    {
        return $this->reason;
    }

    public function apiExtra(): array
    {
        return $this->extra;
    }
}
