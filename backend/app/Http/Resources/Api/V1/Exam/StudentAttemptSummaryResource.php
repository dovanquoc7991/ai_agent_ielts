<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Enums\AttemptStatus;
use App\Models\ExamAttempt;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * History row: no content, no answers. `score` only once the attempt ended (latest non-superseded record);
 * `progress` (answered / total questions) only while it is in progress.
 *
 * @mixin ExamAttempt
 */
class StudentAttemptSummaryResource extends JsonResource
{
    /**
     * Totals over the latest VERIFIED (non-superseded) record of each skill: a full mock sums its Listening and Reading
     * records. `band` is the practice estimate of a single-skill attempt (null for a full mock: no OVERALL band yet);
     * `bands` lists every skill record.
     *
     * @return array{raw_score: float, raw_max: int, percentage: float, band: ?float, bands: list<array{skill: string, raw_score: float, raw_max: int, band: ?float}>}|null
     */
    public static function score(ExamAttempt $attempt): ?array
    {
        if ($attempt->status->hasResult() === false) {
            return null;
        }
        $records = $attempt->latestScores();
        if ($records === []) {
            return null;
        }
        $raw = 0.0;
        $max = 0;
        $bands = [];
        foreach ($records as $record) {
            $raw += (float) $record->raw_score; // a Writing record has no raw score (null counts as 0)
            $max += (int) $record->raw_max;
            $bands[] = [
                'skill' => $record->skill->value,
                'raw_score' => (float) $record->raw_score,
                'raw_max' => (int) $record->raw_max,
                'band' => $record->band !== null ? (float) $record->band : null,
            ];
        }

        return [
            'raw_score' => $raw,
            'raw_max' => $max,
            'percentage' => $max > 0 ? round($raw / $max * 100, 1) : 0.0,
            'band' => count($bands) === 1 ? $bands[0]['band'] : null,
            'bands' => $bands,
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
            'progress' => $a->status === AttemptStatus::IN_PROGRESS ? ['answered' => $a->answeredCount(), 'total' => $a->questionTotal()] : null,
        ];
    }
}
