<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\Question;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Student-safe question: prompt and options only. Accepted answers, their normalized form and explanations live in
 * other tables and are deliberately not touched here (the answers relation is never read).
 *
 * @mixin Question
 */
class StudentQuestionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $q = $this->resource;

        return [
            'id' => $q->public_id,
            'position' => $q->position,
            'marks' => $q->marks,
            'slot_label' => $q->slot_label,
            'payload' => $q->payload,
        ];
    }
}
