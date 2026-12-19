<?php

namespace App\Models;

use App\Enums\IeltsVocabLevel;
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

    protected $fillable = ['owner_user_id', 'title', 'description', 'topic_id', 'pack_id', 'title_vi', 'level', 'ielts_level', 'status', 'position'];

    protected static function booted(): void
    {
        static::forceDeleted(fn (VocabDeck $deck) => app(DeckCoverService::class)->delete($deck->cover_path));
    }

    protected function casts(): array
    {
        return [
            'status' => VocabDeckStatus::class,
            'ielts_level' => IeltsVocabLevel::class,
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

    public function pack(): BelongsTo
    {
        return $this->belongsTo(VocabPack::class, 'pack_id');
    }

    public function deckWords(): HasMany
    {
        return $this->hasMany(VocabDeckWord::class, 'deck_id')->orderBy('position');
    }

    /** Titles are stored in English only; a system deck named after its topic can show the topic's Vietnamese name. */
    public function titleVi(): ?string
    {
        if ($this->owner_user_id === null && $this->title_vi) {
            return $this->title_vi;
        }

        return $this->owner_user_id === null && $this->topic?->name_en === $this->title ? $this->topic->name_vi : null;
    }
}
