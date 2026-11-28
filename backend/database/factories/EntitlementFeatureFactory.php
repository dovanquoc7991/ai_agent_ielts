<?php

namespace Database\Factories;

use App\Models\EntitlementFeature;
use App\Models\UserEntitlement;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EntitlementFeature>
 */
class EntitlementFeatureFactory extends Factory
{
    public function definition(): array
    {
        return ['user_entitlement_id' => UserEntitlement::factory(), 'feature_key' => '*'];
    }
}
