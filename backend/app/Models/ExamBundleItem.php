<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One exam set in a bundle. Removal is soft (`removed_at`); re-adding clears `removed_at` and keeps the original
 * `added_at`, so unique(bundle, set) never blocks. See SCHEMA.md for the grant access rule.
 */
class ExamBundleItem extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = ['exam_bundle_id', 'exam_set_id', 'position', 'added_at', 'removed_at'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'added_at' => 'datetime', 'removed_at' => 'datetime'];
    }

    public function scopeCurrent(Builder $q): Builder
    {
        return $q->whereNull('removed_at');
    }

    public function bundle(): BelongsTo
    {
        return $this->belongsTo(ExamBundle::class, 'exam_bundle_id');
    }

    public function examSet(): BelongsTo
    {
        return $this->belongsTo(ExamSet::class);
    }
}
