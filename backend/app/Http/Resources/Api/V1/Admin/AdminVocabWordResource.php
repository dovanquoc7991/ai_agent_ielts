<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\VocabWord;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Admin view of a bank word; `senses` and `topics` are included when loaded. @mixin VocabWord */
class AdminVocabWordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $w = $this->resource;

        return [
            'id' => $w->public_id,
            'headword' => $w->headword,
            'pos' => $w->pos,
            'ipa_uk' => $w->ipa_uk,
            'ipa_us' => $w->ipa_us,
            'cefr' => $w->cefr,
            'band_min' => $w->band_min === null ? null : (float) $w->band_min,
            'band_max' => $w->band_max === null ? null : (float) $w->band_max,
            'frequency_rank' => $w->frequency_rank,
            'word_family' => $w->word_family ?? [],
            'usage_note_en' => $w->usage_note_en,
            'usage_note_vi' => $w->usage_note_vi,
            'status' => $w->status->value,
            'source' => $w->source,
            'licence' => $w->licence,
            'reviewed_at' => $w->reviewed_at?->toIso8601String(),
            'topics' => $this->whenLoaded('topics', fn () => $w->topics->map(fn ($t) => ['slug' => $t->slug, 'name_en' => $t->name_en])->values()->all()),
            'senses' => $this->whenLoaded('senses', fn () => $w->senses->map(fn ($s) => [
                'position' => $s->position,
                'definition_en' => $s->definition_en,
                'meaning_vi' => $s->meaning_vi,
                'example_en' => $s->example_en,
                'example_vi' => $s->example_vi,
                'collocations' => $s->collocations ?? [],
                'synonyms' => $s->synonyms ?? [],
                'antonyms' => $s->antonyms ?? [],
            ])->values()->all()),
            'created_at' => $w->created_at?->toIso8601String(),
            'updated_at' => $w->updated_at?->toIso8601String(),
        ];
    }
}
