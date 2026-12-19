<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Pack card, from a DeckStepService pack entry. */
class VocabPackResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $e = $this->resource;
        $p = $e['pack'];

        return [
            'slug' => $p->slug,
            'name' => $p->name_en,
            'name_vi' => $p->name_vi,
            'description' => $p->description_en,
            'description_vi' => $p->description_vi,
            'difficulty' => $p->difficulty,
            'range_label' => $p->range_label,
            'target_words' => $p->target_words,
            'art' => $p->art,
            'stations_count' => $e['stations']->count(),
            'words_count' => $e['words_count'],
            'progress' => ['steps_done' => $e['steps_done'], 'steps_total' => $e['steps_total'], 'percent' => $e['percent']],
            'is_new' => $e['is_new'],
            'learners_started' => $e['learners_started'],
        ];
    }
}
