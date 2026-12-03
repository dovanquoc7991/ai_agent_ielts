<?php

namespace App\Models;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * One student run of a published exam version (single scope in Sprint 8). Written only by the services in
 * app/Services/Exams (start, answer save, submit/expiry); a terminal attempt is immutable.
 */
class ExamAttempt extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'user_id', 'exam_version_id', 'mode', 'status', 'result_status', 'config_snapshot', 'start_key',
        'active_client_id', 'entitlement_id', 'entitlement_usage_id', 'started_at', 'deadline_at', 'submitted_at',
        'expired_at', 'last_activity_at', 'last_position',
    ];

    protected function casts(): array
    {
        return [
            'mode' => ExamMode::class,
            'status' => AttemptStatus::class,
            'result_status' => ResultStatus::class,
            'config_snapshot' => 'array',
            'last_position' => 'array',
            'started_at' => 'datetime',
            'deadline_at' => 'datetime',
            'submitted_at' => 'datetime',
            'expired_at' => 'datetime',
            'last_activity_at' => 'datetime',
        ];
    }

    /** Seconds a write is still accepted after `deadline_at` (config snapshot, `autosave.grace_seconds`). */
    public function graceSeconds(): int
    {
        return max(0, (int) ($this->config_snapshot['autosave']['grace_seconds'] ?? config('exam.modes.PRACTICE.autosave.grace_seconds', 10)));
    }

    /** True once `now` is past `deadline_at + grace` (an attempt without a hard deadline never is). */
    public function isPastGrace(?Carbon $now = null): bool
    {
        return $this->deadline_at !== null && ($now ?? now())->greaterThan($this->deadline_at->copy()->addSeconds($this->graceSeconds()));
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function version(): BelongsTo
    {
        return $this->belongsTo(ExamVersion::class, 'exam_version_id');
    }

    public function answers(): HasMany
    {
        return $this->hasMany(AttemptAnswer::class);
    }

    public function scoringRecords(): HasMany
    {
        return $this->hasMany(ScoringRecord::class);
    }
}
