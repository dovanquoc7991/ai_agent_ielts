<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\VocabTopic;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin VocabTopic */
class AdminVocabTopicResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $t = $this->resource;

        return [
            'id' => $t->id, 'slug' => $t->slug, 'name_en' => $t->name_en, 'name_vi' => $t->name_vi, 'position' => $t->position,
            'words_count' => (int) $t->getAttribute('words_count'),
        ];
    }
}
