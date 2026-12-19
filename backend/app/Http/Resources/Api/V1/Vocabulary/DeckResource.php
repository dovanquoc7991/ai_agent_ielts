<?php

namespace App\Http\Resources\Api\V1\Vocabulary;

use App\Enums\IeltsVocabLevel;
use App\Models\VocabDeck;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Learner view of a deck. Expects `topic` loaded and `word_count` set by UserDeckService. @mixin VocabDeck */
class DeckResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $d = $this->resource;

        return [
            'id' => $d->public_id,
            'title' => $d->title,
            // System decks only: the Vietnamese topic name and the level, since a topic has one deck per level.
            'title_vi' => $d->titleVi(),
            'ielts_level' => $d->owner_user_id === null ? ($d->ielts_level ?? IeltsVocabLevel::FUNDAMENTAL)->value : null,
            'description' => $d->description,
            'kind' => $d->owner_user_id === null ? 'SYSTEM' : 'PERSONAL',
            'topic' => $d->topic?->slug,
            // System stations only (loaded by UserDeckService::findVisible): pack and type slugs for the journey back link.
            'pack' => $this->when($d->relationLoaded('pack') && $d->pack, fn () => $d->pack->slug),
            'group' => $this->when($d->relationLoaded('pack') && $d->pack?->relationLoaded('group'), fn () => $d->pack->group?->slug),
            'level' => $d->level,
            'word_count' => (int) $d->getAttribute('word_count'),
            'cover_url' => $d->cover_path ? route('vocab.deck.cover', ['id' => $d->public_id, 'v' => $d->updated_at?->timestamp]) : null,
            'has_word' => $this->when(array_key_exists('has_word', $d->getAttributes()), fn () => (bool) $d->getAttribute('has_word')),
            'created_at' => $d->created_at?->toIso8601String(),
        ];
    }
}
