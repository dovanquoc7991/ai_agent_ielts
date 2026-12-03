<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\ExamAttempt;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Student attempt state: an explicit allowlist. While IN_PROGRESS it never carries correctness, marks, keys,
 * explanations, transcripts or storage data (answers hold only what the student saved). `content` is supplied by the
 * caller (null once the attempt ended).
 *
 * @mixin ExamAttempt
 */
class StudentAttemptResource extends JsonResource
{
    private ?array $content = null;

    public function withContent(?array $content): static
    {
        $this->content = $content;

        return $this;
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
            'config' => StudentExamResource::publicConfig((array) $a->config_snapshot),
            'started_at' => $a->started_at->toIso8601String(),
            'deadline_at' => $a->deadline_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'expired_at' => $a->expired_at?->toIso8601String(),
            'server_now' => now()->toIso8601String(),
            'last_position' => $a->last_position,
            'answers' => $a->answers->map(fn ($row) => [
                'question_id' => $row->question->public_id,
                'value' => $row->text(),
                'client_seq' => $row->client_seq,
                'flagged' => $row->is_flagged,
            ])->values()->all(),
            'content' => $this->content,
        ];
    }
}
