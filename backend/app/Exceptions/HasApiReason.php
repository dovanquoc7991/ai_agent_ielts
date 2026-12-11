<?php

namespace App\Exceptions;

/** Machine-readable top-level fields added to the standard API error envelope. */
interface HasApiReason
{
    public function apiReason(): string;

    /** @return array<string, mixed> */
    public function apiExtra(): array;
}
