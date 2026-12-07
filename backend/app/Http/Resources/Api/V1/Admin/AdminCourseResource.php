<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\Course;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Expects `sessions` loaded and `enrollments` counted by the controller. @mixin Course */
class AdminCourseResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $c = $this->resource;

        return [
            'id' => $c->public_id,
            'title' => $c->title,
            'description' => $c->description,
            'status' => $c->status->value,
            'enrolled_count' => (int) ($c->enrollments_count ?? 0),
            'sessions_count' => $c->sessions->count(),
            'sessions' => $c->sessions->map(fn ($s) => [
                'id' => $s->id,
                'title' => $s->title,
                'starts_at' => $s->starts_at->toIso8601String(),
                'ends_at' => $s->ends_at->toIso8601String(),
            ])->values()->all(),
            'created_at' => $c->created_at?->toIso8601String(),
            'updated_at' => $c->updated_at?->toIso8601String(),
        ];
    }
}
