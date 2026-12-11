<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\SpellPoolEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin SpellPoolEntry */
class AdminSpellPoolResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $e = $this->resource;

        return [
            'id' => $e->public_id, 'category' => $e->category->value, 'value' => $e->value, 'locale_tags' => $e->locale_tags, 'difficulty' => $e->difficulty,
            'spoken_hint' => $e->spoken_hint, 'enabled' => $e->enabled, 'source' => $e->source, 'licence' => $e->licence,
            'created_at' => $e->created_at?->toIso8601String(), 'updated_at' => $e->updated_at?->toIso8601String(),
        ];
    }
}
