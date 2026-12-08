<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** `payload` holds the answer key and is server-side only (never serialised to the client as is). */
class GameRound extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = ['session_id', 'position', 'user_word_id', 'word_id', 'payload', 'response', 'is_correct', 'response_ms'];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'payload' => 'array',
            'response' => 'array',
            'is_correct' => 'boolean',
            'response_ms' => 'integer',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(GameSession::class, 'session_id');
    }

    public function userWord(): BelongsTo
    {
        return $this->belongsTo(UserWord::class);
    }

    public function word(): BelongsTo
    {
        return $this->belongsTo(VocabWord::class, 'word_id');
    }
}
