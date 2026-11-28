<?php

namespace Database\Factories;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Models\User;
use App\Models\UserEntitlement;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<UserEntitlement>
 */
class UserEntitlementFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'sequence' => 1,
            'source' => EntitlementSource::ADMIN_GRANT,
            'kind' => EntitlementKind::TEST_CREDITS,
            'status' => EntitlementStatus::ACTIVE,
            'tests_total' => 10,
            'tests_used' => 0,
            'is_unlimited_tests' => false,
            'starts_at' => now()->subMinute(),
            'expires_at' => null,
        ];
    }

    public function expired(): static
    {
        return $this->state(fn () => ['status' => EntitlementStatus::EXPIRED, 'expires_at' => now()->subDay()]);
    }

    public function exhausted(): static
    {
        return $this->state(fn () => ['status' => EntitlementStatus::EXHAUSTED, 'tests_used' => 10]);
    }
}
