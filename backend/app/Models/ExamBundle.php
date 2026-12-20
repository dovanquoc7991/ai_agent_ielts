<?php

namespace App\Models;

use App\Enums\BundleStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A sellable list of exam sets. Price 0 means a free trial bundle. Edits to price/validity only affect future grants. */
class ExamBundle extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'slug', 'title_en', 'title_vi', 'description_en', 'description_vi', 'thumbnail_path',
        'price_amount', 'currency', 'validity_days', 'status', 'position',
    ];

    protected function casts(): array
    {
        return [
            'price_amount' => 'integer',
            'validity_days' => 'integer',
            'position' => 'integer',
            'status' => BundleStatus::class,
        ];
    }

    public function isTrial(): bool
    {
        return $this->price_amount === 0;
    }

    public function scopePublished(Builder $q): Builder
    {
        return $q->where('status', BundleStatus::PUBLISHED->value);
    }

    /** All item rows, including soft-removed ones. */
    public function items(): HasMany
    {
        return $this->hasMany(ExamBundleItem::class)->orderBy('position');
    }

    /** Items currently in the bundle (what new buyers get). */
    public function currentItems(): HasMany
    {
        return $this->items()->whereNull('removed_at');
    }

    public function grants(): HasMany
    {
        return $this->hasMany(ExamBundleGrant::class);
    }
}
