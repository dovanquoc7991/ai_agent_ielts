<?php

namespace Database\Factories;

use App\Models\Package;
use App\Models\PackageEntitlementRule;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PackageEntitlementRule>
 */
class PackageEntitlementRuleFactory extends Factory
{
    public function definition(): array
    {
        return [
            'package_id' => Package::factory(),
            'kind' => 'TEST_CREDITS',
            'config' => ['tests' => 10],
        ];
    }
}
