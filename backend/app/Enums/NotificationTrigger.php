<?php

namespace App\Enums;

/** Derived notification milestones of a schedule item. Key format: {type}:{id}:{trigger}. */
enum NotificationTrigger: string
{
    case BEFORE_30 = 'BEFORE_30';
    case BEFORE_15 = 'BEFORE_15';
    case START = 'START';
    case END = 'END';

    /** Minutes before starts_at; null for END, which is relative to ends_at. */
    public function minutesBefore(): ?int
    {
        return match ($this) {
            self::BEFORE_30 => 30,
            self::BEFORE_15 => 15,
            self::START => 0,
            self::END => null,
        };
    }
}
