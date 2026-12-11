<?php

namespace App\Models;

use App\Enums\SpellCategory;
use App\Enums\SpellMode;
use App\Enums\SpellSessionStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SpellSession extends Model
{
    use HasFactory, HasPublicId;

    public $timestamps = false;

    protected $fillable = [
        'user_id', 'mode', 'category', 'level', 'accent', 'seed', 'generator_version', 'item_count', 'status',
        'correct_count', 'score_pct', 'started_at', 'submitted_at', 'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'mode' => SpellMode::class,
            'category' => SpellCategory::class,
            'status' => SpellSessionStatus::class,
            'level' => 'integer',
            'seed' => 'integer',
            'generator_version' => 'integer',
            'item_count' => 'integer',
            'correct_count' => 'integer',
            'score_pct' => 'integer',
            'started_at' => 'datetime',
            'submitted_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(SpellItem::class, 'session_id');
    }
}
