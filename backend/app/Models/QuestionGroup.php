<?php

namespace App\Models;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Enums\Skill;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** The unit of reuse and revisioning. `payload` never holds answer keys (they live in question_answers). */
class QuestionGroup extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'lineage_id', 'revision', 'skill', 'module', 'question_type', 'passage_id', 'title',
        'instruction', 'payload', 'scoring_mode', 'status', 'frozen_at', 'source', 'original_content_confirmed_at',
        'original_content_confirmed_by', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'skill' => Skill::class,
            'module' => Module::class,
            'question_type' => QuestionType::class,
            'scoring_mode' => ScoringMode::class,
            'status' => ContentStatus::class,
            'payload' => 'array',
            'revision' => 'integer',
            'frozen_at' => 'datetime',
            'original_content_confirmed_at' => 'datetime',
        ];
    }

    public function isFrozen(): bool
    {
        return $this->frozen_at !== null;
    }

    public function passage(): BelongsTo
    {
        return $this->belongsTo(Passage::class);
    }

    public function questions(): HasMany
    {
        return $this->hasMany(Question::class)->orderBy('position');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
