<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class VocabularyExample extends Model
{
    public const SOURCES = ['manual', 'ai'];

    protected $fillable = [
        'vocabulary_id',
        'sentence',
        'translation_vi',
        'highlight',
        'source',
        'position',
    ];

    protected $casts = [
        'position' => 'integer',
    ];

    public function vocabulary(): BelongsTo
    {
        return $this->belongsTo(Vocabulary::class);
    }

    public function favorites(): HasMany
    {
        return $this->hasMany(VocabularyExampleFavorite::class);
    }
}
