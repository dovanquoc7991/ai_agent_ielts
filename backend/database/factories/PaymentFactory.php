<?php

namespace Database\Factories;

use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Payment>
 */
class PaymentFactory extends Factory
{
    public function definition(): array
    {
        return [
            'public_id' => (string) Str::ulid(),
            'order_id' => Order::factory(),
            'user_id' => fn (array $attrs) => Order::find($attrs['order_id'])->user_id,
            'provider' => 'manual',
            'method' => 'bank_transfer',
            'status' => PaymentStatus::PENDING,
            'amount' => fn (array $attrs) => Order::find($attrs['order_id'])->total_amount,
            'currency' => 'USD',
            'is_test' => false,
        ];
    }

    public function paid(): static
    {
        return $this->state(fn () => ['status' => PaymentStatus::PAID, 'paid_at' => now()]);
    }
}
