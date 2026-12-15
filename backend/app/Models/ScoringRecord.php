<?php

namespace App\Models;

use App\Enums\EvaluationStatus;
use App\Enums\FeedbackLanguage;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Append-only: a correction inserts a new row with `supersedes_id`; only `status` may flip to SUPERSEDED. */
class ScoringRecord extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'exam_attempt_id', 'skill', 'scope', 'source', 'status', 'supersedes_id', 'raw_score', 'raw_max', 'band', 'evaluated_at',
        'attempt_answer_id', 'criteria', 'feedback', 'feedback_language', 'rubric_version', 'provider', 'model',
        'evaluator_id', 'claimed_at', 'evaluation_status', 'evaluation_attempts', 'error_code',
    ];

    protected function casts(): array
    {
        return [
            'skill' => Skill::class,
            'scope' => ScoringScope::class,
            'source' => ScoringSource::class,
            'status' => ScoringStatus::class,
            'raw_score' => 'decimal:1',
            'raw_max' => 'integer',
            'band' => 'decimal:1',
            'evaluated_at' => 'datetime',
            'criteria' => 'array',
            'feedback_language' => FeedbackLanguage::class,
            'claimed_at' => 'datetime',
            'evaluation_status' => EvaluationStatus::class,
            'evaluation_attempts' => 'integer',
        ];
    }

    public function attempt(): BelongsTo
    {
        return $this->belongsTo(ExamAttempt::class, 'exam_attempt_id');
    }

    public function answer(): BelongsTo
    {
        return $this->belongsTo(AttemptAnswer::class, 'attempt_answer_id');
    }

    public function evaluator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'evaluator_id');
    }

    public function examinerFeedback(): HasMany
    {
        return $this->hasMany(ExaminerFeedback::class);
    }
}
