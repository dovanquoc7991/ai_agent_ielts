<?php

namespace App\Models;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\Skill;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Support\Carbon;

/**
 * Stable container identity. `status`: DRAFT (never published), PUBLISHED, ARCHIVED (hidden from student listings,
 * still visible to admins). A set is removed with a real delete only while no version was ever published, so the
 * `deleted_at` column of the table is not used.
 */
class ExamSet extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = ['public_id', 'slug', 'title', 'thumbnail_path', 'kind', 'skill', 'module', 'status', 'first_published_at', 'scheduled_start_at', 'scheduled_end_at', 'current_version_id', 'created_by', 'sale_only'];

    protected function casts(): array
    {
        return [
            'kind' => ExamMode::class,
            'skill' => Skill::class,
            'module' => Module::class,
            'status' => PublicationStatus::class,
            'first_published_at' => 'datetime',
            'scheduled_start_at' => 'datetime',
            'scheduled_end_at' => 'datetime',
            'schedule_changed_at' => 'datetime',
            'sale_only' => 'boolean',
        ];
    }

    /** What a (future) student catalog may list: published sets whose current version is published. */
    public function scopeVisibleToStudents(Builder $q): Builder
    {
        return $q->where('status', PublicationStatus::PUBLISHED->value)
            ->whereHas('currentVersion', fn (Builder $v) => $v->where('status', PublicationStatus::PUBLISHED->value));
    }

    /**
     * Release window state (ADR-019): null without any scheduled_* value, UPCOMING before the start, CLOSED at or after
     * the end, otherwise OPEN. Pure attribute math, so a list costs no extra query.
     */
    public function scheduleState(?Carbon $now = null): ?string
    {
        if ($this->scheduled_start_at === null && $this->scheduled_end_at === null) {
            return null;
        }
        $now ??= now();

        return match (true) {
            $this->scheduled_start_at !== null && $now->lt($this->scheduled_start_at) => 'UPCOMING',
            $this->scheduled_end_at !== null && $now->gte($this->scheduled_end_at) => 'CLOSED',
            default => 'OPEN',
        };
    }

    /** @return array{starts_at: ?string, ends_at: ?string, state: string}|null the student `schedule` block */
    public function schedulePayload(?Carbon $now = null): ?array
    {
        $state = $this->scheduleState($now);

        return $state === null ? null : [
            'starts_at' => $this->scheduled_start_at?->toIso8601String(),
            'ends_at' => $this->scheduled_end_at?->toIso8601String(),
            'state' => $state,
        ];
    }

    public function versions(): HasMany
    {
        return $this->hasMany(ExamVersion::class)->orderBy('version');
    }

    /** Attempts of every version of this set ("in use" indicator and the admin attempt list). */
    public function attempts(): HasManyThrough
    {
        return $this->hasManyThrough(ExamAttempt::class, ExamVersion::class, 'exam_set_id', 'exam_version_id');
    }

    public function currentVersion(): BelongsTo
    {
        return $this->belongsTo(ExamVersion::class, 'current_version_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
