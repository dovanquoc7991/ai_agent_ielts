<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Exactly one of word_id (bank word) or user_word_id (learner word) is set; enforced by the service, not the database. */
class VocabDeckWord extends Model
{
    public $timestamps = false;

    protected $fillable = ['deck_id', 'word_id', 'user_word_id', 'position'];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    public function deck(): BelongsTo
    {
        return $this->belongsTo(VocabDeck::class, 'deck_id');
    }

    public function word(): BelongsTo
    {
        return $this->belongsTo(VocabWord::class, 'word_id');
    }

    public function userWord(): BelongsTo
    {
        return $this->belongsTo(UserWord::class);
    }
}
