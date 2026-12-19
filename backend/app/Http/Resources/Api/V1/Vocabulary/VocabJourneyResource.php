<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** The map of one pack, from DeckStepService::journey(). */
class VocabJourneyResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $j = $this->resource;
        $group = $j['group'];

        return [
            'group' => ['slug' => $group->slug, 'name' => $group->name_en, 'name_vi' => $group->name_vi],
            'pack' => (new VocabPackResource($j))->resolve($request),
            'packs' => $j['siblings']->map(fn ($p) => [
                'slug' => $p['pack']->slug, 'name' => $p['pack']->name_en, 'name_vi' => $p['pack']->name_vi,
                'range_label' => $p['pack']->range_label, 'percent' => $p['percent'],
            ])->all(),
            'stations' => $j['stations']->map(fn ($s) => (new DeckResource($s['deck']))->resolve($request) + $s['progress'])->all(),
            'current_station' => $j['current_station'],
        ];
    }
}
