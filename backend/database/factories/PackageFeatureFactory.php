<?php

namespace Database\Factories;

use App\Models\Package;
use App\Models\PackageFeature;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PackageFeature>
 */
class PackageFeatureFactory extends Factory
{
    public function definition(): array
    {
        return [
            'package_id' => Package::factory(),
            'label' => fake()->sentence(4),
            'feature_key' => null,
            'sort_order' => 0,
            'is_highlight' => false,
        ];
    }
}
