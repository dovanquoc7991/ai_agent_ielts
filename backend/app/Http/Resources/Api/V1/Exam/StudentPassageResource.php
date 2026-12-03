<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\Passage;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Student-safe passage. The transcript, source and attestation fields are admin-only and are never listed here
 * (a transcript may be shown after submission by a later, separate serializer).
 *
 * @mixin Passage
 */
class StudentPassageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $p = $this->resource;

        return [
            'id' => $p->public_id,
            'skill' => $p->skill->value,
            'title' => $p->title,
            'body' => $p->body,
            'audio' => $p->audioAsset ? (new StudentMediaResource($p->audioAsset))->resolve($request) : null,
        ];
    }
}
