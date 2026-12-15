<?php

namespace App\Enums;

/** scoring_records.evaluation_status: state of the AI evaluation job (null for non-AI records). */
enum EvaluationStatus: string
{
    case PENDING = 'PENDING';
    case PROCESSING = 'PROCESSING';
    case COMPLETED = 'COMPLETED';
    case FAILED = 'FAILED';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::PENDING => [self::PROCESSING, self::FAILED],
            self::PROCESSING => [self::COMPLETED, self::FAILED, self::PENDING], // PENDING = retry
            self::FAILED => [self::PENDING], // admin requeue
            self::COMPLETED => [],
        }, true);
    }
}
