<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\QuestionGroup;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Admin view: includes accepted answers and explanations. Never use this class for a student response (the
 * student-safe serializers live in Resources/Api/V1/Exam).
 *
 * @mixin QuestionGroup
 */
class AdminQuestionGroupResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $g = $this->resource;

        return [
            'id' => $g->public_id,
            'lineage_id' => $g->lineage_id,
            'revision' => $g->revision,
            'skill' => $g->skill->value,
            'module' => $g->module->value,
            'question_type' => $g->question_type->value,
            'passage_id' => $this->whenLoaded('passage', fn () => $g->passage?->public_id),
            'passage' => $this->whenLoaded('passage', fn () => $g->passage ? ['id' => $g->passage->public_id, 'title' => $g->passage->title, 'revision' => $g->passage->revision] : null),
            'title' => $g->title,
            'instruction' => $g->instruction,
            'payload' => $g->payload,
            'scoring_mode' => $g->scoring_mode->value,
            'status' => $g->status->value,
            'is_frozen' => $g->isFrozen(),
            'frozen_at' => $g->frozen_at?->toIso8601String(),
            'source' => $g->source,
            'original_content_confirmed_at' => $g->original_content_confirmed_at?->toIso8601String(),
            'questions_count' => $this->whenCounted('questions'),
            'questions' => $this->whenLoaded('questions', fn () => $g->questions->map(fn ($q) => [
                'id' => $q->public_id,
                'position' => $q->position,
                'marks' => $q->marks,
                'slot_label' => $q->slot_label,
                'payload' => $q->payload,
                'answers' => $q->relationLoaded('answers')
                    ? $q->answers->map(fn ($a) => ['value' => $a->value, 'is_primary' => $a->is_primary, 'position' => $a->position])->values()->all()
                    : null,
                'explanation' => $q->relationLoaded('explanation') ? $q->explanation?->body : null,
            ])->values()->all()),
            'created_at' => $g->created_at?->toIso8601String(),
            'updated_at' => $g->updated_at?->toIso8601String(),
        ];
    }
}
