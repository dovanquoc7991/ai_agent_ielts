<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Examiner (ADMIN in Phase 2) comment on a scoring record. Actions are audited through audit_logs. */
class ExaminerFeedback extends Model
{
    use HasFactory;

    protected $table = 'examiner_feedback';

    protected $fillable = ['scoring_record_id', 'examiner_id', 'comment', 'annotations'];

    protected function casts(): array
    {
        return ['annotations' => 'array'];
    }

    public function scoringRecord(): BelongsTo
    {
        return $this->belongsTo(ScoringRecord::class);
    }

    public function examiner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'examiner_id');
    }
}
