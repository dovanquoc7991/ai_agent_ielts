<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VocabularyExampleFavorite extends Model
{
    protected $fillable = [
        'user_id',
        'vocabulary_example_id',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function example(): BelongsTo
    {
        return $this->belongsTo(VocabularyExample::class, 'vocabulary_example_id');
    }
}
