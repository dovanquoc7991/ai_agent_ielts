<?php

namespace App\Models;

use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Append-only: a correction inserts a new row with `supersedes_id`; only `status` may flip to SUPERSEDED. */
class ScoringRecord extends Model
{
    use HasPublicId;

    protected $fillable = [
        'public_id', 'exam_attempt_id', 'skill', 'scope', 'source', 'status', 'supersedes_id', 'raw_score', 'raw_max', 'band', 'evaluated_at',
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
        ];
    }

    public function attempt(): BelongsTo
    {
        return $this->belongsTo(ExamAttempt::class, 'exam_attempt_id');
    }
}
