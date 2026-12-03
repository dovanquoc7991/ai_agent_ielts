<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ExamVersion;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ExamVersion */
class AdminExamVersionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $v = $this->resource;

        return [
            'version' => $v->version,
            'status' => $v->status->value,
            'is_current' => $this->whenLoaded('set', fn () => $v->set->current_version_id === $v->id),
            'immutable' => ! $v->isDraft(),
            'allowed_modes' => $v->allowed_modes,
            'config' => $v->config,
            'notes' => $v->notes,
            'published_at' => $v->published_at?->toIso8601String(),
            'content_hash' => $v->content_hash,
            'sections' => $this->whenLoaded('sections', fn () => $v->sections->map(fn ($s) => [
                'skill' => $s->skill->value,
                'position' => $s->position,
                'title' => $s->title,
                'config' => $s->config,
                'parts' => $s->parts->map(fn ($p) => [
                    'position' => $p->position,
                    'label' => $p->label,
                    'instruction' => $p->instruction,
                    'passage' => $p->passage ? [
                        'id' => $p->passage->public_id, 'title' => $p->passage->title, 'skill' => $p->passage->skill->value,
                        'revision' => $p->passage->revision, 'status' => $p->passage->status->value,
                    ] : null,
                    'items' => $p->items->map(fn ($i) => [
                        'position' => $i->position,
                        'number_start' => $i->number_start,
                        'number_end' => $i->number_end,
                        'group' => [
                            'id' => $i->group->public_id, 'title' => $i->group->title, 'skill' => $i->group->skill->value,
                            'question_type' => $i->group->question_type->value, 'revision' => $i->group->revision,
                            'status' => $i->group->status->value, 'is_frozen' => $i->group->isFrozen(),
                            'questions_count' => $i->group->questions_count,
                        ],
                    ])->values()->all(),
                ])->values()->all(),
            ])->values()->all()),
            'created_at' => $v->created_at?->toIso8601String(),
            'updated_at' => $v->updated_at?->toIso8601String(),
        ];
    }
}
