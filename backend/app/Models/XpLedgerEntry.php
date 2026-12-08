<?php

namespace App\Models;

use App\Enums\XpEventType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Append-only: never updated by the application. unique(user_id, dedupe_key) makes awards idempotent; delta is always > 0. */
class XpLedgerEntry extends Model
{
    use HasFactory;

    protected $table = 'xp_ledger';

    public const UPDATED_AT = null;

    protected $fillable = ['user_id', 'event_type', 'source_ref', 'delta', 'dedupe_key', 'day_key'];

    protected function casts(): array
    {
        return [
            'event_type' => XpEventType::class,
            'delta' => 'integer',
            'day_key' => 'date',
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
}
