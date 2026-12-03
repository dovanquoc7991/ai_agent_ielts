<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Enums\ScoringStatus;
use App\Models\ExamAttempt;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * History row: no content, no answers. `score` only once the attempt ended (latest non-superseded record).
 *
 * @mixin ExamAttempt
 */
class StudentAttemptSummaryResource extends JsonResource
{
    /** @return array{raw_score: float, raw_max: int, percentage: float}|null */
    public static function score(ExamAttempt $attempt): ?array
    {
        $record = $attempt->scoringRecords->where('status', ScoringStatus::VERIFIED)->sortByDesc('id')->first();
        if ($record === null || $attempt->status->hasResult() === false) {
            return null;
        }
        $max = (int) $record->raw_max;

        return [
            'raw_score' => (float) $record->raw_score,
            'raw_max' => $max,
            'percentage' => $max > 0 ? round((float) $record->raw_score / $max * 100, 1) : 0.0,
        ];
    }

    public function toArray(Request $request): array
    {
        $a = $this->resource;

        return [
            'id' => $a->public_id,
            'mode' => $a->mode->value,
            'status' => $a->status->value,
            'result_status' => $a->result_status->value,
            'exam' => StudentExamResource::summary($a->version->set, $a->version),
            'started_at' => $a->started_at->toIso8601String(),
            'deadline_at' => $a->deadline_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'expired_at' => $a->expired_at?->toIso8601String(),
            'score' => self::score($a),
        ];
    }
}
