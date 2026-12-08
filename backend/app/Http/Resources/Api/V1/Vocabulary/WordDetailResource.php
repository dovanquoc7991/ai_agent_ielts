<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use Illuminate\Http\Request;

/** Detail of a PUBLISHED bank word: the list item plus every sense, notes and word family. */
class WordDetailResource extends WordResource
{
    public function toArray(Request $request): array
    {
        $w = $this->resource;

        return parent::toArray($request) + [
            'frequency_rank' => $w->frequency_rank,
            'word_family' => $w->word_family ?? [],
            'usage_note_en' => $w->usage_note_en,
            'usage_note_vi' => $w->usage_note_vi,
            'senses' => $w->senses->map(fn ($s) => [
                'position' => $s->position,
                'definition_en' => $s->definition_en,
                'meaning_vi' => $s->meaning_vi,
                'example_en' => $s->example_en,
                'example_vi' => $s->example_vi,
                'collocations' => $s->collocations ?? [],
                'synonyms' => $s->synonyms ?? [],
                'antonyms' => $s->antonyms ?? [],
            ])->values()->all(),
        ];
    }
}
