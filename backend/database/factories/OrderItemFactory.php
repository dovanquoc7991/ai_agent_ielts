<?php

namespace Database\Factories;

use App\Enums\PackageType;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Package;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<OrderItem>
 */
class OrderItemFactory extends Factory
{
    public function definition(): array
    {
        $price = fake()->numberBetween(1000, 20000);

        return [
            'order_id' => Order::factory(),
            'package_id' => Package::factory(),
            'quantity' => 1,
            'package_name' => fake()->words(3, true),
            'package_type' => PackageType::TEST_QUANTITY,
            'unit_price_amount' => $price,
            'line_total_amount' => $price,
            'tests_total' => 10,
            'unlimited_tests' => false,
            'features_snapshot' => [],
            'entitlement_plan' => ['tests' => 10],
        ];
    }
}
