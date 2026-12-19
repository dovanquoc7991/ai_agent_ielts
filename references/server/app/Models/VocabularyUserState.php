<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VocabularyUserState extends Model
{
    protected $fillable = [
        'user_id',
        'vocabulary_id',
        'is_learned',
        'is_favorite',
        'learned_at',
    ];

    protected $casts = [
        'is_learned' => 'boolean',
        'is_favorite' => 'boolean',
        'learned_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function vocabulary(): BelongsTo
    {
        return $this->belongsTo(Vocabulary::class);
    }
}
