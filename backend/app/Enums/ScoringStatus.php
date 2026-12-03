<?php

namespace App\Enums;

/** scoring_records.status (SCORING_AND_ANALYTICS section 5). Deterministic objective grading is VERIFIED. */
enum ScoringStatus: string
{
    case PENDING = 'PENDING';
    case ESTIMATED = 'ESTIMATED';
    case VERIFIED = 'VERIFIED';
    case SUPERSEDED = 'SUPERSEDED';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::PENDING => [self::ESTIMATED, self::VERIFIED, self::SUPERSEDED],
            self::ESTIMATED => [self::VERIFIED, self::SUPERSEDED],
            self::VERIFIED => [self::SUPERSEDED],
            self::SUPERSEDED => [],
        }, true);
    }
}
