<?php

namespace App\Models;

use App\Enums\EventStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Event extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = ['public_id', 'title', 'description', 'starts_at', 'ends_at', 'all_day', 'status', 'created_by'];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'schedule_changed_at' => 'datetime',
            'all_day' => 'boolean',
            'status' => EventStatus::class,
        ];
    }

    public function scopeActive(Builder $q): Builder
    {
        return $q->where('status', EventStatus::ACTIVE->value);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }
}
