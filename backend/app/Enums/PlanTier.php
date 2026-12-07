<?php

namespace App\Enums;

/** Subscription plan tier. FREE is implicit (no tiered entitlement) and is never stored. */
enum PlanTier: string
{
    case FREE = 'FREE';
    case PLUS = 'PLUS';
    case PREMIUM = 'PREMIUM';

    public function rank(): int
    {
        return match ($this) {
            self::FREE => 0,
            self::PLUS => 1,
            self::PREMIUM => 2,
        };
    }
}
