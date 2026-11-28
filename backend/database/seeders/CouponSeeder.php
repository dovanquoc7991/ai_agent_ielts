<?php

namespace Database\Seeders;

use App\Enums\DiscountType;
use App\Models\CouponCode;
use Illuminate\Database\Seeder;

/** Local sample coupon. */
class CouponSeeder extends Seeder
{
    public function run(): void
    {
        CouponCode::firstOrCreate(
            ['code' => 'SAMPLE10'],
            [
                'description' => 'Sample coupon (local dev only)',
                'discount_type' => DiscountType::PERCENT,
                'discount_value' => 10,
                'usage_limit_per_user' => 1,
                'is_active' => true,
            ],
        );
    }
}
