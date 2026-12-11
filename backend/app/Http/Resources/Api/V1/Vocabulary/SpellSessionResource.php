<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Models\SpellSession;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** History row of a lab session: no items and no keys. @mixin SpellSession */
class SpellSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $s = $this->resource;

        return [
            'id' => $s->public_id, 'mode' => $s->mode->value, 'category' => $s->category->value, 'level' => $s->level, 'accent' => $s->accent,
            'status' => $s->status->value, 'item_count' => $s->item_count, 'correct_count' => $s->correct_count, 'score_pct' => $s->score_pct,
            'started_at' => $s->started_at->toIso8601String(), 'submitted_at' => $s->submitted_at?->toIso8601String(),
        ];
    }
}
