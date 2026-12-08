<?php

namespace App\Models;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Enums\ScoringStatus;
use App\Models\Concerns\HasPublicId;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * One student run of a published exam version (single scope in Sprint 8). Written only by the services in
 * app/Services/Exams (start, answer save, submit/expiry); a terminal attempt is immutable.
 */
class ExamAttempt extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'user_id', 'exam_version_id', 'mode', 'status', 'result_status', 'config_snapshot', 'start_key',
        'active_client_id', 'entitlement_id', 'entitlement_usage_id', 'started_at', 'counted_at', 'deadline_at', 'submitted_at',
        'expired_at', 'last_activity_at', 'last_position', 'active_seconds', 'active_seconds_tracked',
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
            'counted_at' => 'datetime',
            'deadline_at' => 'datetime',
            'submitted_at' => 'datetime',
            'expired_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'active_seconds' => 'integer',
            'active_seconds_tracked' => 'boolean',
        ];
    }

    /**
     * The ONE active-time rule: sets `last_activity_at = $now` and, for a tracked attempt, adds the time since the
     * previous activity only when that gap is within `exam.attempt.heartbeat_gap_seconds` (a longer gap is idle or
     * browsing and adds 0). Does not save; call inside the attempt row lock and let the caller's save persist it.
     */
    public function recordActivity(CarbonInterface $now): void
    {
        if ($this->active_seconds_tracked && $this->last_activity_at !== null) {
            $elapsed = max(0, (int) $this->last_activity_at->diffInSeconds($now, false));
            if ($elapsed <= (int) config('exam.attempt.heartbeat_gap_seconds', 90)) {
                $this->active_seconds += $elapsed;
            }
        }
        $this->last_activity_at = $now;
    }

    /** Seconds a write is still accepted after `deadline_at` (config snapshot, `autosave.grace_seconds`). */
    public function graceSeconds(): int
    {
        return max(0, (int) ($this->config_snapshot['autosave']['grace_seconds'] ?? config('exam.modes.SKILL_TEST.autosave.grace_seconds', 10)));
    }

    /** True once `now` is past `deadline_at + grace` (an attempt without a hard deadline never is). */
    public function isPastGrace(?Carbon $now = null): bool
    {
        return $this->deadline_at !== null && ($now ?? now())->greaterThan($this->deadline_at->copy()->addSeconds($this->graceSeconds()));
    }

    /**
     * Latest VERIFIED (non-superseded) scoring record per skill, in first-recorded order: one for a single-skill
     * attempt, one per section skill for a full mock. Uses the loaded `scoringRecords` relation.
     *
     * @return list<ScoringRecord>
     */
    public function latestScores(): array
    {
        return $this->scoringRecords->where('status', ScoringStatus::VERIFIED)->sortBy('id')
            ->groupBy(fn (ScoringRecord $r) => $r->skill->value)
            ->map(fn ($group) => $group->last())->values()->all();
    }

    /** Number of numbered questions in the attempt's exam version (0 for a version that was never numbered). */
    public function questionTotal(): int
    {
        return (int) DB::table('exam_items')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $this->exam_version_id)->whereNotNull('exam_items.number_start')
            ->sum(DB::raw('exam_items.number_end - exam_items.number_start + 1'));
    }

    /** Questions that currently hold an answer (a flag or a cleared value is not an answer). */
    public function answeredCount(): int
    {
        return $this->answers()->whereNotNull('answer')->count();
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

    public function recordings(): HasMany
    {
        return $this->hasMany(SpeakingRecording::class);
    }

    public function scoringRecords(): HasMany
    {
        return $this->hasMany(ScoringRecord::class);
    }
}
