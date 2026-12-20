<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ExamSet;
use App\Services\Exams\ExamAdminService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ExamSet */
class AdminExamSetResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $s = $this->resource;
        $summary = fn ($v) => ['version' => $v->version, 'status' => $v->status->value, 'published_at' => $v->published_at?->toIso8601String()];

        return [
            'id' => $s->public_id,
            'slug' => $s->slug,
            'title' => $s->title,
            'kind' => $s->kind->value,
            'skill' => $s->skill?->value,
            'module' => $s->module->value,
            'status' => $s->status->value,
            'sale_only' => (bool) $s->sale_only,
            'part_number' => $this->when(array_key_exists('part_number', $s->getAttributes()) || $s->hasAttribute('part_number'), fn () => $s->getAttribute('part_number')),
            'in_bundle' => $this->when($s->hasAttribute('in_bundle'), fn () => $s->getAttribute('in_bundle')),
            'thumbnail_url' => ExamAdminService::thumbnailUrl($s->thumbnail_path),
            'first_published_at' => $s->first_published_at?->toIso8601String(),
            'scheduled_start_at' => $s->scheduled_start_at?->toIso8601String(),
            'scheduled_end_at' => $s->scheduled_end_at?->toIso8601String(),
            'current_version' => $this->whenLoaded('currentVersion', fn () => $s->currentVersion ? $summary($s->currentVersion) : null),
            'versions' => $this->whenLoaded('versions', fn () => $s->versions->map($summary)->values()->all()),
            // Present when the controller counted attempts (list and detail): a set with attempts is "in use".
            'attempts_count' => $this->whenCounted('attempts'),
            'in_use' => $this->whenCounted('attempts', fn ($count) => $count > 0),
            'created_at' => $s->created_at?->toIso8601String(),
            'updated_at' => $s->updated_at?->toIso8601String(),
        ];
    }
}
