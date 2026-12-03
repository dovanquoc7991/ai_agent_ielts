<?php

namespace App\Enums;

/** exam_attempts.status (EXAM_ENGINE_ARCHITECTURE section 5). Every state except IN_PROGRESS is terminal for answers. */
enum AttemptStatus: string
{
    case IN_PROGRESS = 'IN_PROGRESS';
    case SUBMITTED = 'SUBMITTED';
    case EXPIRED = 'EXPIRED';
    case ABANDONED = 'ABANDONED';
    case VOIDED = 'VOIDED';

    public function isTerminal(): bool
    {
        return $this !== self::IN_PROGRESS;
    }

    /** States that have a result (graded). */
    public function hasResult(): bool
    {
        return $this === self::SUBMITTED || $this === self::EXPIRED;
    }

    public function canTransitionTo(self $to): bool
    {
        return $this === self::IN_PROGRESS && $to !== self::IN_PROGRESS;
    }
}
