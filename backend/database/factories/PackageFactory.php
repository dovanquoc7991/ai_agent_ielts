<?php

namespace Database\Factories;

use App\Enums\DurationUnit;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Models\Package;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Package>
 */
class PackageFactory extends Factory
{
    public function definition(): array
    {
        $name = fake()->unique()->words(3, true).' '.fake()->unique()->numberBetween(1, 99999);

        return [
            'slug' => Str::slug($name),
            'name' => Str::title($name),
            'short_description' => fake()->sentence(),
            'description' => fake()->paragraph(),
            'type' => PackageType::TEST_QUANTITY,
            'price_amount' => fake()->numberBetween(1000, 20000),
            'original_price_amount' => null,
            'currency' => 'USD',
            'tests_total' => 10,
            'unlimited_tests' => false,
            'validity_value' => null,
            'validity_unit' => null,
            'expires_with_duration' => true,
            'usage_restrictions' => null,
            'status' => PackageStatus::ACTIVE,
            'is_featured' => false,
            'display_order' => 0,
            'max_quantity_per_order' => 1,
        ];
    }

    public function active(): static
    {
        return $this->state(fn () => ['status' => PackageStatus::ACTIVE]);
    }

    public function draft(): static
    {
        return $this->state(fn () => ['status' => PackageStatus::DRAFT]);
    }

    public function inactive(): static
    {
        return $this->state(fn () => ['status' => PackageStatus::INACTIVE]);
    }

    public function featured(): static
    {
        return $this->state(fn () => ['is_featured' => true]);
    }

    public function monthly(int $months = 1): static
    {
        return $this->state(fn () => [
            'type' => PackageType::MONTHLY, 'tests_total' => null, 'unlimited_tests' => true,
            'validity_value' => $months, 'validity_unit' => DurationUnit::MONTH,
        ]);
    }

    public function yearly(int $years = 1): static
    {
        return $this->state(fn () => [
            'type' => PackageType::YEARLY, 'tests_total' => null, 'unlimited_tests' => true,
            'validity_value' => $years, 'validity_unit' => DurationUnit::YEAR,
        ]);
    }

    public function hybrid(?int $tests = 10, int $months = 1): static
    {
        return $this->state(fn () => [
            'type' => PackageType::HYBRID, 'tests_total' => $tests, 'unlimited_tests' => $tests === null,
            'validity_value' => $months, 'validity_unit' => DurationUnit::MONTH,
        ]);
    }
}
