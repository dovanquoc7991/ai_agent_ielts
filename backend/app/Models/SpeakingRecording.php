<?php

namespace App\Models;

use App\Enums\RecordingDeleteReason;
use App\Enums\RecordingStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Metadata of one Speaking take; audio bytes live on the private `disk`. `deleted_at` marks file removal (rows are kept). */
class SpeakingRecording extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'exam_attempt_id', 'question_id', 'client_recording_id', 'take_no', 'status', 'mime_type',
        'duration_ms', 'size_bytes', 'sha256', 'segment_count', 'disk', 'path', 'failure_code',
        'last_segment_at', 'finalized_at', 'locked_at', 'retain_until', 'deleted_at', 'deleted_reason',
    ];

    /** Storage internals and the client-supplied id are never serialized. */
    protected $hidden = ['id', 'exam_attempt_id', 'question_id', 'client_recording_id', 'disk', 'path', 'sha256', 'failure_code'];

    protected function casts(): array
    {
        return [
            'take_no' => 'integer',
            'status' => RecordingStatus::class,
            'duration_ms' => 'integer',
            'size_bytes' => 'integer',
            'segment_count' => 'integer',
            'last_segment_at' => 'datetime',
            'finalized_at' => 'datetime',
            'locked_at' => 'datetime',
            'retain_until' => 'datetime',
            'deleted_at' => 'datetime',
            'deleted_reason' => RecordingDeleteReason::class,
        ];
    }

    public function attempt(): BelongsTo
    {
        return $this->belongsTo(ExamAttempt::class, 'exam_attempt_id');
    }

    public function question(): BelongsTo
    {
        return $this->belongsTo(Question::class);
    }

    public function segments(): HasMany
    {
        return $this->hasMany(RecordingSegment::class)->orderBy('seq');
    }

    public function scopeForAttempt(Builder $query, ExamAttempt|int $attempt): Builder
    {
        return $query->where('exam_attempt_id', $attempt instanceof ExamAttempt ? $attempt->id : $attempt);
    }

    /** Rows whose audio has not been deleted. */
    public function scopeLive(Builder $query): Builder
    {
        return $query->whereNull('deleted_at');
    }

    /** Live rows past their retention date (input of recordings:purge). */
    public function scopeExpiredRetention(Builder $query, $now = null): Builder
    {
        return $query->whereNull('deleted_at')->where('retain_until', '<=', $now ?? now());
    }
}
