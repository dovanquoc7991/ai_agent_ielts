<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\VocabDeck;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Admin view of a system deck; expects `topic` and `deck_words_count`, and `deckWords.word` for the detail. @mixin VocabDeck */
class AdminVocabDeckResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $d = $this->resource;

        return [
            'id' => $d->public_id,
            'title' => $d->title,
            'description' => $d->description,
            'topic' => $d->topic?->slug,
            'level' => $d->level,
            'cover_url' => $d->cover_path ? route('admin.vocab.deck.cover', ['publicId' => $d->public_id, 'v' => $d->updated_at?->timestamp]) : null,
            'status' => $d->status->value,
            'position' => $d->position,
            'words_count' => (int) $d->getAttribute('deck_words_count'),
            'words' => $this->whenLoaded('deckWords', fn () => $d->deckWords->map(fn ($r) => [
                'position' => $r->position,
                'word_id' => $r->word?->public_id,
                'headword' => $r->word?->headword,
                'pos' => $r->word?->pos,
                'status' => $r->word?->status->value,
            ])->values()->all()),
            'created_at' => $d->created_at?->toIso8601String(),
            'updated_at' => $d->updated_at?->toIso8601String(),
        ];
    }
}
