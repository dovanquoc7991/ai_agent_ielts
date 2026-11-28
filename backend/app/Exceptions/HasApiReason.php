<?php

namespace App\Exceptions;

/**
 * Exceptions that add a machine-readable top-level `reason` (and optional extra top-level keys such as `data`)
 * to the standard error envelope. The frontend branches on `reason`, never on `message`.
 */
interface HasApiReason
{
    public function apiReason(): string;

    /** @return array<string, mixed> extra top-level keys merged into the envelope (e.g. ['data' => cart]). */
    public function apiExtra(): array;
}
