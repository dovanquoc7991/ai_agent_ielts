<?php

namespace App\Models;

use App\Enums\DurationUnit;
use App\Enums\PackageType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id', 'package_id', 'quantity', 'package_name', 'package_type', 'unit_price_amount',
        'original_unit_price_amount', 'line_total_amount', 'tests_total', 'unlimited_tests', 'validity_value',
        'validity_unit', 'features_snapshot', 'entitlement_plan',
    ];

    protected function casts(): array
    {
        return [
            'package_type' => PackageType::class,
            'validity_unit' => DurationUnit::class,
            'unlimited_tests' => 'boolean',
            'unit_price_amount' => 'integer',
            'original_unit_price_amount' => 'integer',
            'line_total_amount' => 'integer',
            'features_snapshot' => 'array',
            'entitlement_plan' => 'array',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class)->withTrashed();
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(UserEntitlement::class);
    }
}
