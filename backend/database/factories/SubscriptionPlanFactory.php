<?php

namespace Database\Factories;

use App\Enums\BillingInterval;
use App\Enums\PackageStatus;
use App\Enums\PlanTier;
use App\Models\SubscriptionPlan;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<SubscriptionPlan>
 */
class SubscriptionPlanFactory extends Factory
{
    public function definition(): array
    {
        return [
            'code' => 'plan-'.fake()->unique()->numberBetween(1, 99999999),
            'tier' => PlanTier::PLUS,
            'name' => fake()->words(2, true),
            'billing_interval' => BillingInterval::MONTHLY,
            'price_amount' => 499,
            'currency' => 'USD',
            'status' => PackageStatus::ACTIVE,
            'display_order' => 0,
        ];
    }
}
