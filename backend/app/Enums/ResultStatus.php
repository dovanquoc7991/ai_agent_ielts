<?php

namespace App\Enums;

/** exam_attempts.result_status. Listening is objective only, so it goes PENDING -> COMPLETE (PARTIAL arrives with Writing/Speaking). */
enum ResultStatus: string
{
    case PENDING = 'PENDING';
    case PARTIAL = 'PARTIAL';
    case COMPLETE = 'COMPLETE';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::PENDING => [self::PARTIAL, self::COMPLETE],
            self::PARTIAL => [self::COMPLETE],
            self::COMPLETE => [],
        }, true);
    }
}
