<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vocabulary extends Model
{
    public const TYPES = ['word', 'phrase', 'idiom', 'collocation'];
    public const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
    public const CREATION_MODES = ['manual', 'ai'];
    public const STATUSES = ['draft', 'published'];
    public const LIST_FIELDS = ['synonyms', 'antonyms', 'collocations', 'related_phrases'];

    protected $table = 'vocabularies';

    protected $fillable = [
        'term',
        'type',
        'ipa',
        'part_of_speech',
        'definition_en',
        'meaning_vi',
        'level',
        'topic',
        'synonyms',
        'antonyms',
        'collocations',
        'related_phrases',
        'usage_note',
        'creation_mode',
        'status',
        'published_at',
        'created_by',
    ];

    protected $casts = [
        'synonyms' => 'array',
        'antonyms' => 'array',
        'collocations' => 'array',
        'related_phrases' => 'array',
        'published_at' => 'datetime',
    ];

    public function examples(): HasMany
    {
        return $this->hasMany(VocabularyExample::class)->orderBy('position')->orderBy('id');
    }

    public function userStates(): HasMany
    {
        return $this->hasMany(VocabularyUserState::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function scopePublished(Builder $query): Builder
    {
        return $query->where('status', 'published');
    }
}
