<?php

namespace App\Models;

use App\Enums\PublicationStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** PUBLISHED and ARCHIVED versions are immutable (enforced in ExamAdminService, the only writer). */
class ExamVersion extends Model
{
    use HasFactory;

    protected $fillable = [
        'exam_set_id', 'version', 'status', 'config', 'allowed_modes', 'published_at', 'published_by', 'content_hash', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'status' => PublicationStatus::class,
            'version' => 'integer',
            'config' => 'array',
            'allowed_modes' => 'array',
            'published_at' => 'datetime',
        ];
    }

    public function isDraft(): bool
    {
        return $this->status === PublicationStatus::DRAFT;
    }

    public function set(): BelongsTo
    {
        return $this->belongsTo(ExamSet::class, 'exam_set_id');
    }

    public function sections(): HasMany
    {
        return $this->hasMany(ExamSection::class)->orderBy('position');
    }

    public function publisher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'published_by')->withTrashed();
    }
}
