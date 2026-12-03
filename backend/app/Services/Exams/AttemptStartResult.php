<?php

namespace App\Services\Exams;

use App\Models\ExamAttempt;

/** `$replayed`: the same Idempotency-Key was seen before. `$resumed`: an IN_PROGRESS attempt already existed. */
final class AttemptStartResult
{
    public function __construct(
        public readonly ExamAttempt $attempt,
        public readonly bool $replayed = false,
        public readonly bool $resumed = false,
    ) {}

    public function created(): bool
    {
        return ! $this->replayed && ! $this->resumed;
    }
}
