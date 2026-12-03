<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ExamAttempt;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Read-only admin row of an attempt (no answers, no keys).
 *
 * @mixin ExamAttempt
 */
class AdminExamAttemptResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $a = $this->resource;
        $record = $a->scoringRecords->sortByDesc('id')->first();

        return [
            'id' => $a->public_id,
            'mode' => $a->mode->value,
            'status' => $a->status->value,
            'result_status' => $a->result_status->value,
            'version' => $a->version->version,
            'user' => Fmt::user($a->user),
            'started_at' => $a->started_at->toIso8601String(),
            'deadline_at' => $a->deadline_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'expired_at' => $a->expired_at?->toIso8601String(),
            'raw_score' => $record !== null ? (float) $record->raw_score : null,
            'raw_max' => $record?->raw_max,
        ];
    }
}
