<?php

namespace Database\Factories;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Order>
 */
class OrderFactory extends Factory
{
    public function definition(): array
    {
        $total = fake()->numberBetween(1000, 20000);

        return [
            'public_id' => (string) Str::ulid(),
            'user_id' => User::factory(),
            'status' => OrderStatus::PENDING,
            'payment_status' => PaymentStatus::PENDING,
            'currency' => 'USD',
            'subtotal_amount' => $total,
            'discount_amount' => 0,
            'total_amount' => $total,
        ];
    }

    public function paid(): static
    {
        return $this->state(fn () => [
            'status' => OrderStatus::CONFIRMED,
            'payment_status' => PaymentStatus::PAID,
            'fulfilled_at' => now(),
        ]);
    }
}
