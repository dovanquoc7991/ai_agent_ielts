<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Models\GameSession;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** History row of a game session: no rounds and no answer keys. @mixin GameSession */
class GameSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $s = $this->resource;

        return [
            'id' => $s->public_id, 'purpose' => $s->purpose->value, 'game' => $s->game->value, 'difficulty' => $s->difficulty->value, 'source_kind' => $s->source_kind->value,
            'source_ref' => $s->source_ref, 'status' => $s->status->value, 'round_count' => $s->round_count, 'correct_count' => $s->correct_count,
            'accuracy' => $s->correct_count === null || $s->round_count < 1 ? null : round($s->correct_count / $s->round_count, 4),
            'score' => $s->score, 'duration_ms' => $s->duration_ms, 'xp_awarded' => $s->xp_awarded,
            'started_at' => $s->started_at->toIso8601String(), 'finished_at' => $s->finished_at?->toIso8601String(),
        ];
    }
}
