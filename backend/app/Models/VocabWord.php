<?php

namespace App\Models;

use App\Enums\VocabWordStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Global word bank entry. Admins write it through TopicWordService, which keeps learners' saved copies when a word is deleted. */
class VocabWord extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'headword', 'headword_key', 'pos', 'ipa_uk', 'ipa_us', 'cefr', 'band_min', 'band_max', 'frequency_rank',
        'word_family', 'usage_note_en', 'usage_note_vi', 'audio_uk_asset_id', 'audio_us_asset_id', 'status',
        'source', 'licence', 'reviewed_by', 'reviewed_at', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'status' => VocabWordStatus::class,
            'band_min' => 'decimal:1',
            'band_max' => 'decimal:1',
            'frequency_rank' => 'integer',
            'word_family' => 'array',
            'reviewed_at' => 'datetime',
        ];
    }

    public function senses(): HasMany
    {
        return $this->hasMany(VocabSense::class, 'word_id')->orderBy('position');
    }

    public function topics(): BelongsToMany
    {
        return $this->belongsToMany(VocabTopic::class, 'vocab_word_topic', 'word_id', 'topic_id');
    }

    public function audioUk(): BelongsTo
    {
        return $this->belongsTo(MediaAsset::class, 'audio_uk_asset_id');
    }

    public function audioUs(): BelongsTo
    {
        return $this->belongsTo(MediaAsset::class, 'audio_us_asset_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by')->withTrashed();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
