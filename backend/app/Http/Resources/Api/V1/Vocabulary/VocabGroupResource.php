<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Hub tile of a vocabulary type, from DeckStepService::groups() items. */
class VocabGroupResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $g = $this->resource['group'];

        return [
            'slug' => $g->slug,
            'name' => $g->name_en,
            'name_vi' => $g->name_vi,
            'lead' => $g->lead_en,
            'lead_vi' => $g->lead_vi,
            'art' => $g->art,
            'packs_count' => $this->resource['packs_count'],
            'topics_count' => $this->resource['topics_count'],
            'coming_soon' => $this->resource['coming_soon'],
            'progress' => ['steps_done' => $this->resource['steps_done'], 'steps_total' => $this->resource['steps_total'], 'percent' => $this->resource['percent']],
        ];
    }
}
