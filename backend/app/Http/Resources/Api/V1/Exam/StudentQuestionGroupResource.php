<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\QuestionGroup;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Student-safe question group. `payload` is a strict whitelist that can never hold an answer key (enforced by
 * QuestionPayloadValidator); keys live in question_answers and are not read here.
 *
 * @mixin QuestionGroup
 */
class StudentQuestionGroupResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $g = $this->resource;

        return [
            'id' => $g->public_id,
            'skill' => $g->skill->value,
            'question_type' => $g->question_type->value,
            'title' => $g->title,
            'instruction' => $g->instruction,
            'scoring_mode' => $g->scoring_mode->value,
            'payload' => $g->payload,
            'passage_id' => $g->passage?->public_id,
            'questions' => $this->whenLoaded('questions', fn () => $g->questions
                ->map(fn ($q) => (new StudentQuestionResource($q))->resolve($request))->values()->all()),
        ];
    }
}
