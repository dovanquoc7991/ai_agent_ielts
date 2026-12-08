<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CourseSession extends Model
{
    use HasFactory;

    protected $fillable = ['course_id', 'title', 'starts_at', 'ends_at'];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'schedule_changed_at' => 'datetime',
        ];
    }

    /** Sessions of PUBLISHED, non-deleted courses (both through the Course relation) the user is enrolled in. */
    public function scopeVisibleTo(Builder $q, User $user): Builder
    {
        return $q->whereHas('course', fn (Builder $c) => $c->published()
            ->whereHas('enrollments', fn (Builder $e) => $e->where('user_id', $user->id)));
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }
}
