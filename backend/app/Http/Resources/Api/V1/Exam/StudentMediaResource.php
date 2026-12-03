<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\MediaAsset;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Student-safe media reference: no disk, path, hash or origin data. A controlled access URL is added by the
 * student attempt endpoints (Sprint 8); this resource never exposes a file location.
 *
 * @mixin MediaAsset
 */
class StudentMediaResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $m = $this->resource;

        return [
            'id' => $m->public_id,
            'kind' => $m->kind->value,
            'mime_type' => $m->mime_type,
            'duration_ms' => $m->duration_ms,
            'width' => $m->width,
            'height' => $m->height,
            'alt_text' => $m->alt_text,
        ];
    }
}
