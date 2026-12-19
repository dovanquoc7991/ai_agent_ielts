<?php

namespace App\Models;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\Skill;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A frozen passage (frozen_at set at publish) is never updated; edits create the next revision. */
class Passage extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'lineage_id', 'revision', 'skill', 'module', 'title', 'body', 'audio_asset_id', 'transcript', 'explanation_html',
        'status', 'frozen_at', 'source', 'original_content_confirmed_at', 'original_content_confirmed_by', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'skill' => Skill::class,
            'module' => Module::class,
            'status' => ContentStatus::class,
            'revision' => 'integer',
            'frozen_at' => 'datetime',
            'original_content_confirmed_at' => 'datetime',
        ];
    }

    public function isFrozen(): bool
    {
        return $this->frozen_at !== null;
    }

    public function audioAsset(): BelongsTo
    {
        return $this->belongsTo(MediaAsset::class, 'audio_asset_id');
    }

    public function groups(): HasMany
    {
        return $this->hasMany(QuestionGroup::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
