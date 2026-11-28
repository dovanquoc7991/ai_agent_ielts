<?php

namespace App\Enums;

enum EntitlementStatus: string
{
    case ACTIVE = 'ACTIVE';
    case EXPIRED = 'EXPIRED';
    case EXHAUSTED = 'EXHAUSTED';
    case REVOKED = 'REVOKED';
    case SUSPENDED = 'SUSPENDED';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::ACTIVE => [self::EXPIRED, self::EXHAUSTED, self::REVOKED, self::SUSPENDED],
            self::SUSPENDED => [self::ACTIVE, self::REVOKED],
            self::EXPIRED, self::EXHAUSTED => [self::REVOKED],
            self::REVOKED => [],
        }, true);
    }
}
