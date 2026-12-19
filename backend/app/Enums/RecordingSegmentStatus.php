<?php

namespace App\Enums;

/** recording_segments.status. */
enum RecordingSegmentStatus: string
{
    case RECEIVED = 'RECEIVED';
    case ASSEMBLED = 'ASSEMBLED';

    public function canTransitionTo(self $to): bool
    {
        return $this === self::RECEIVED && $to === self::ASSEMBLED;
    }
}
