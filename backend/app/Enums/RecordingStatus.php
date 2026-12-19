<?php

namespace App\Enums;

/** speaking_recordings.status: lifecycle of one recorded take. */
enum RecordingStatus: string
{
    case RECORDING = 'RECORDING';
    case UPLOADING = 'UPLOADING';
    case ASSEMBLING = 'ASSEMBLING';
    case COMPLETE = 'COMPLETE';
    case INTERRUPTED = 'INTERRUPTED';
    case FAILED = 'FAILED';
    case DISCARDED = 'DISCARDED';
    case DELETED = 'DELETED';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::RECORDING => [self::UPLOADING, self::ASSEMBLING, self::INTERRUPTED, self::FAILED, self::DISCARDED],
            self::UPLOADING => [self::ASSEMBLING, self::INTERRUPTED, self::FAILED, self::DISCARDED],
            self::ASSEMBLING => [self::COMPLETE, self::FAILED],
            self::INTERRUPTED => [self::UPLOADING, self::ASSEMBLING, self::FAILED, self::DISCARDED],
            self::FAILED => [self::ASSEMBLING, self::DISCARDED], // retry assembly or give up
            self::COMPLETE => [self::DELETED],
            self::DISCARDED => [self::DELETED],
            self::DELETED => [],
        }, true);
    }
}
