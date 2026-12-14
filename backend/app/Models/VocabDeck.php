<?php

namespace App\Models;

use App\Enums\VocabDeckStatus;
use App\Models\Concerns\HasPublicId;
use App\Services\Vocabulary\DeckCoverService;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/** System deck when owner_user_id is null (archived via status); learner deck otherwise (soft-deleted). */
class VocabDeck extends Model
{
    use HasFactory, HasPublicId, SoftDeletes;

    protected $fillable = ['owner_user_id', 'title', 'description', 'topic_id', 'level', 'status', 'position'];

    protected static function booted(): void
    {
        static::forceDeleted(fn (VocabDeck $deck) => app(DeckCoverService::class)->delete($deck->cover_path));
    }

    protected function casts(): array
    {
        return [
            'status' => VocabDeckStatus::class,
            'position' => 'integer',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function topic(): BelongsTo
    {
        return $this->belongsTo(VocabTopic::class, 'topic_id');
    }

    public function deckWords(): HasMany
    {
        return $this->hasMany(VocabDeckWord::class, 'deck_id')->orderBy('position');
    }
}
