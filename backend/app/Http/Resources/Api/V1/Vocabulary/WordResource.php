<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Models\VocabWord;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Learner view of a PUBLISHED bank word (list item). Expects `senses` and `topics` loaded; `saved` and `user_word_id`
 * come from WordBankService::annotateSaved (the non-persisted `learner_word_id`).
 *
 * @mixin VocabWord
 */
class WordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $w = $this->resource;
        $first = $w->senses->first();
        $saved = $w->getAttribute('learner_word_id');

        return [
            'id' => $w->public_id,
            'headword' => $w->headword,
            'pos' => $w->pos,
            'ipa_uk' => $w->ipa_uk,
            'ipa_us' => $w->ipa_us,
            'cefr' => $w->cefr,
            'band_min' => $w->band_min === null ? null : (float) $w->band_min,
            'band_max' => $w->band_max === null ? null : (float) $w->band_max,
            'meaning_vi' => $first?->meaning_vi,
            'definition_en' => $first?->definition_en,
            'topics' => $w->topics->map(fn ($t) => ['slug' => $t->slug, 'name_en' => $t->name_en, 'name_vi' => $t->name_vi])->values()->all(),
            'saved' => $saved !== null,
            'user_word_id' => $saved,
        ];
    }
}
