<?php

namespace App\Models;

use App\Enums\BillingInterval;
use App\Enums\PackageStatus;
use App\Enums\PlanTier;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SubscriptionPlan extends Model
{
    use HasFactory;

    protected $fillable = [
        'code', 'tier', 'name', 'billing_interval', 'price_amount', 'currency', 'status', 'display_order',
    ];

    protected function casts(): array
    {
        return [
            'tier' => PlanTier::class,
            'billing_interval' => BillingInterval::class,
            'price_amount' => 'integer',
            'status' => PackageStatus::class,
            'display_order' => 'integer',
        ];
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class, 'plan_id');
    }
}
