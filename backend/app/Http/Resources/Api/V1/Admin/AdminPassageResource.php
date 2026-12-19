<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\Passage;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Passage */
class AdminPassageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $p = $this->resource;

        return [
            'id' => $p->public_id,
            'lineage_id' => $p->lineage_id,
            'revision' => $p->revision,
            'skill' => $p->skill->value,
            'module' => $p->module->value,
            'title' => $p->title,
            'body' => $p->body,
            'audio' => $this->whenLoaded('audioAsset', fn () => $p->audioAsset ? new AdminMediaAssetResource($p->audioAsset) : null),
            'transcript' => $p->transcript,
            'explanation_html' => $p->explanation_html,
            'status' => $p->status->value,
            'is_frozen' => $p->isFrozen(),
            'frozen_at' => $p->frozen_at?->toIso8601String(),
            'source' => $p->source,
            'original_content_confirmed_at' => $p->original_content_confirmed_at?->toIso8601String(),
            'groups_count' => $this->whenCounted('groups'),
            'created_at' => $p->created_at?->toIso8601String(),
            'updated_at' => $p->updated_at?->toIso8601String(),
        ];
    }
}
