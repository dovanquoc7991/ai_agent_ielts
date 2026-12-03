<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\MediaAsset;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin MediaAsset */
class AdminMediaAssetResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $m = $this->resource;

        return [
            'id' => $m->public_id,
            'kind' => $m->kind->value,
            'status' => $m->status->value,
            'mime_type' => $m->mime_type,
            'size_bytes' => $m->size_bytes,
            'duration_ms' => $m->duration_ms,
            'width' => $m->width,
            'height' => $m->height,
            'sha256' => $m->sha256,
            'original_name' => $m->original_name,
            'alt_text' => $m->alt_text,
            'source' => $m->source,
            'original_content_confirmed_at' => $m->original_content_confirmed_at?->toIso8601String(),
            'original_content_confirmed_by' => $this->whenLoaded('confirmedBy', fn () => Fmt::user($m->confirmedBy)),
            'uploaded_by' => $this->whenLoaded('uploader', fn () => Fmt::user($m->uploader)),
            'file_url' => '/api/v1/admin/media/'.$m->public_id.'/file',
            'created_at' => $m->created_at?->toIso8601String(),
            'updated_at' => $m->updated_at?->toIso8601String(),
        ];
    }
}
