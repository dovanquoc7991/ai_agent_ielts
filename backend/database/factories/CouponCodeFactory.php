<?php

namespace Database\Factories;

use App\Enums\DiscountType;
use App\Models\CouponCode;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<CouponCode>
 */
class CouponCodeFactory extends Factory
{
    public function definition(): array
    {
        return [
            'code' => strtoupper(fake()->unique()->bothify('SAVE-####-??')),
            'description' => null,
            'discount_type' => DiscountType::PERCENT,
            'discount_value' => 10,
            'usage_limit_per_user' => 1,
            'is_active' => true,
        ];
    }

    public function fixed(int $amount = 500): static
    {
        return $this->state(fn () => ['discount_type' => DiscountType::FIXED, 'discount_value' => $amount]);
    }
}
