<?php

namespace Database\Factories;

use App\Models\EntitlementUsage;
use App\Models\UserEntitlement;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EntitlementUsage>
 */
class EntitlementUsageFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_entitlement_id' => UserEntitlement::factory(),
            'user_id' => fn (array $attrs) => UserEntitlement::find($attrs['user_entitlement_id'])->user_id,
            'feature_key' => '*',
            'usage_type' => 'TEST_CONSUMED',
            'quantity' => 1,
        ];
    }
}
