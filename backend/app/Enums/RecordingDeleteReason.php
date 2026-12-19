<?php

namespace App\Enums;

/** speaking_recordings.deleted_reason: why the audio file was removed. */
enum RecordingDeleteReason: string
{
    case USER = 'USER';
    case ADMIN = 'ADMIN';
    case RETENTION = 'RETENTION';
    case DISCARD = 'DISCARD';
}
