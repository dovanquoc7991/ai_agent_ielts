<?php

namespace Database\Factories;

use App\Enums\SubscriptionStatus;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Subscription>
 */
class SubscriptionFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'plan_id' => SubscriptionPlan::factory(),
            'tier' => 'PLUS',
            'status' => SubscriptionStatus::ACTIVE,
            'current_period_start' => now()->subDay(),
            'current_period_end' => now()->addDays(29),
            'cancel_at_period_end' => false,
        ];
    }

    public function expired(): static
    {
        return $this->state(fn () => [
            'status' => SubscriptionStatus::EXPIRED,
            'current_period_start' => now()->subDays(40),
            'current_period_end' => now()->subDays(10),
        ]);
    }
}
