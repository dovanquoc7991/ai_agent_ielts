<?php

namespace App\Models;

use App\Enums\DurationUnit;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Enums\PlanTier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Package extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'slug', 'name', 'short_description', 'description', 'type', 'tier', 'price_amount', 'original_price_amount',
        'currency', 'tests_total', 'unlimited_tests', 'validity_value', 'validity_unit', 'expires_with_duration',
        'usage_restrictions', 'status', 'is_featured', 'display_order', 'max_quantity_per_order',
        'meta_title', 'meta_description',
    ];

    protected function casts(): array
    {
        return [
            'type' => PackageType::class,
            'tier' => PlanTier::class,
            'status' => PackageStatus::class,
            'validity_unit' => DurationUnit::class,
            'price_amount' => 'integer',
            'original_price_amount' => 'integer',
            'tests_total' => 'integer',
            'validity_value' => 'integer',
            'unlimited_tests' => 'boolean',
            'expires_with_duration' => 'boolean',
            'is_featured' => 'boolean',
            'display_order' => 'integer',
            'max_quantity_per_order' => 'integer',
        ];
    }

    /** Publicly visible: ACTIVE and not archived (soft delete scope already excludes archived). */
    public function scopePublic(Builder $query): Builder
    {
        return $query->where('status', PackageStatus::ACTIVE->value);
    }

    public function features(): HasMany
    {
        return $this->hasMany(PackageFeature::class)->orderBy('sort_order')->orderBy('id');
    }

    public function entitlementRules(): HasMany
    {
        return $this->hasMany(PackageEntitlementRule::class);
    }

    public function orderItems(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    /** Derived discount percent (never stored). */
    public function discountPercent(): ?int
    {
        if (! $this->original_price_amount || $this->original_price_amount <= $this->price_amount) {
            return null;
        }

        return (int) round((1 - $this->price_amount / $this->original_price_amount) * 100);
    }
}
