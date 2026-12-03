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

/**
 * Stable container identity. `status`: DRAFT (never published), PUBLISHED, ARCHIVED (hidden from student listings,
 * still visible to admins). A set is removed with a real delete only while no version was ever published, so the
 * `deleted_at` column of the table is not used.
 */
class ExamSet extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = ['public_id', 'slug', 'title', 'kind', 'skill', 'module', 'status', 'current_version_id', 'created_by'];

    protected function casts(): array
    {
        return [
            'kind' => ExamMode::class,
            'skill' => Skill::class,
            'module' => Module::class,
            'status' => PublicationStatus::class,
        ];
    }

    /** What a (future) student catalog may list: published sets whose current version is published. */
    public function scopeVisibleToStudents(Builder $q): Builder
    {
        return $q->where('status', PublicationStatus::PUBLISHED->value)
            ->whereHas('currentVersion', fn (Builder $v) => $v->where('status', PublicationStatus::PUBLISHED->value));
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
