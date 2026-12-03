<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\ExamAttempt;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Result of an ended attempt, read from stored rows (never recomputed). `review` is built by the caller from the
 * attempt's feedback configuration (null when feedback is `none`). `band` is always null in Sprint 8.
 *
 * @mixin ExamAttempt
 */
class StudentAttemptResultResource extends JsonResource
{
    private ?array $review = null;

    public function withReview(?array $review): static
    {
        $this->review = $review;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $a = $this->resource;
        $score = StudentAttemptSummaryResource::score($a);
        $endedAt = $a->submitted_at ?? $a->expired_at;

        return [
            'attempt' => [
                'id' => $a->public_id,
                'mode' => $a->mode->value,
                'status' => $a->status->value,
                'started_at' => $a->started_at->toIso8601String(),
                'submitted_at' => $a->submitted_at?->toIso8601String(),
                'expired_at' => $a->expired_at?->toIso8601String(),
                'time_taken_seconds' => $endedAt !== null ? max(0, (int) $a->started_at->diffInSeconds($endedAt, false)) : null,
                'exam' => StudentExamResource::summary($a->version->set, $a->version),
            ],
            'score' => $score === null ? null : $score + ['source' => 'AUTO', 'status' => 'VERIFIED'],
            'band' => null,
            'review' => $this->review,
        ];
    }
}
