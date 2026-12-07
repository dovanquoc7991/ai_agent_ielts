<?php

namespace App\Models;

use App\Enums\CourseStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Course extends Model
{
    use HasFactory, HasPublicId, SoftDeletes;

    protected $fillable = ['public_id', 'title', 'description', 'status', 'created_by'];

    protected function casts(): array
    {
        return [
            'status' => CourseStatus::class,
        ];
    }

    public function scopePublished(Builder $q): Builder
    {
        return $q->where('status', CourseStatus::PUBLISHED->value);
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(CourseSession::class)->orderBy('starts_at')->orderBy('id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(CourseEnrollment::class);
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'course_enrollments')->withPivot('enrolled_at')->withTimestamps();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
