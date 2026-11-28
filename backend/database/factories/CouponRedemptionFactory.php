<?php

namespace Database\Factories;

use App\Enums\CouponRedemptionStatus;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\Order;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<CouponRedemption>
 */
class CouponRedemptionFactory extends Factory
{
    public function definition(): array
    {
        return [
            'coupon_code_id' => CouponCode::factory(),
            'order_id' => Order::factory(),
            'user_id' => fn (array $attrs) => Order::find($attrs['order_id'])->user_id,
            'discount_amount' => 500,
            'redeemed_at' => now(),
            'status' => CouponRedemptionStatus::APPLIED,
        ];
    }
}
