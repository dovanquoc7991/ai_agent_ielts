<?php

namespace App\Models;

use App\Enums\GameDifficulty;
use App\Enums\GameSessionPurpose;
use App\Enums\GameSessionStatus;
use App\Enums\GameSourceKind;
use App\Enums\GameType;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GameSession extends Model
{
    use HasFactory, HasPublicId;

    public $timestamps = false;

    protected $fillable = [
        'user_id', 'purpose', 'need_correct', 'hearts_awarded', 'game', 'difficulty', 'source_kind', 'source_ref', 'seed', 'status', 'round_count', 'correct_count',
        'score', 'duration_ms', 'xp_awarded', 'started_at', 'finished_at', 'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'purpose' => GameSessionPurpose::class,
            'need_correct' => 'integer',
            'hearts_awarded' => 'integer',
            'game' => GameType::class,
            'difficulty' => GameDifficulty::class,
            'source_kind' => GameSourceKind::class,
            'status' => GameSessionStatus::class,
            'seed' => 'integer',
            'round_count' => 'integer',
            'correct_count' => 'integer',
            'score' => 'integer',
            'duration_ms' => 'integer',
            'xp_awarded' => 'integer',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function rounds(): HasMany
    {
        return $this->hasMany(GameRound::class, 'session_id');
    }
}
