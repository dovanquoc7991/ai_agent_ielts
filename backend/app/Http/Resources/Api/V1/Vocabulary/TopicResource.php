<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Models\VocabTopic;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Topic with `words_count` (PUBLISHED words). @mixin VocabTopic */
class TopicResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $t = $this->resource;

        return ['slug' => $t->slug, 'name_en' => $t->name_en, 'name_vi' => $t->name_vi, 'words_count' => (int) $t->getAttribute('words_count')];
    }
}
