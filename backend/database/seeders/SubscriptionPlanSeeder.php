<?php

namespace Database\Seeders;

use App\Enums\BillingInterval;
use App\Enums\PackageStatus;
use App\Enums\PlanTier;
use App\Models\SubscriptionPlan;
use Illuminate\Database\Seeder;

/**
 * Basic (FREE tier), Plus and Premium plans. USD prices use cents; VND prices use whole đồng (ADR-004: one currency per
 * row). Quotas live in config/exam.php plan_quotas. Idempotent: rows are matched on code.
 */
class SubscriptionPlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            ['basic', PlanTier::FREE, 'Basic', null, 'USD', 0],
            ['plus-monthly', PlanTier::PLUS, 'Plus', BillingInterval::MONTHLY, 'USD', 499],
            ['plus-yearly', PlanTier::PLUS, 'Plus', BillingInterval::YEARLY, 'USD', 4999],
            ['premium-monthly', PlanTier::PREMIUM, 'Premium', BillingInterval::MONTHLY, 'USD', 999],
            ['premium-yearly', PlanTier::PREMIUM, 'Premium', BillingInterval::YEARLY, 'USD', 9999],
            ['plus-monthly-vnd', PlanTier::PLUS, 'Plus', BillingInterval::MONTHLY, 'VND', 99000],
            ['plus-yearly-vnd', PlanTier::PLUS, 'Plus', BillingInterval::YEARLY, 'VND', 990000],
            ['premium-monthly-vnd', PlanTier::PREMIUM, 'Premium', BillingInterval::MONTHLY, 'VND', 199000],
            ['premium-yearly-vnd', PlanTier::PREMIUM, 'Premium', BillingInterval::YEARLY, 'VND', 1990000],
        ];

        foreach ($plans as $order => [$code, $tier, $name, $interval, $currency, $price]) {
            SubscriptionPlan::updateOrCreate(['code' => $code], [
                'tier' => $tier,
                'name' => $name,
                'billing_interval' => $interval,
                'price_amount' => $price,
                'currency' => $currency,
                'status' => PackageStatus::ACTIVE,
                'display_order' => $order,
            ]);
        }
    }
}
