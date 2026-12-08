<?php

namespace App\Models;

use App\Enums\VocabRating;
use App\Enums\VocabReviewSource;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Append-only review log row: no updated_at, never updated by the application. unique(user_id, client_event_id) is the idempotency key. */
class VocabReview extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = [
        'user_id', 'user_word_id', 'client_event_id', 'source', 'rating', 'box_before', 'box_after', 'due_after',
        'day_key', 'reviewed_at', 'client_reviewed_at', 'received_at', 'latency_ms', 'applied',
    ];

    protected function casts(): array
    {
        return [
            'source' => VocabReviewSource::class,
            'rating' => VocabRating::class,
            'box_before' => 'integer',
            'box_after' => 'integer',
            'due_after' => 'date',
            'day_key' => 'date',
            'reviewed_at' => 'datetime',
            'client_reviewed_at' => 'datetime',
            'received_at' => 'datetime',
            'latency_ms' => 'integer',
            'applied' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::updating(fn () => false);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function userWord(): BelongsTo
    {
        return $this->belongsTo(UserWord::class);
    }
}
