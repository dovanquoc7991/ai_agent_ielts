<?php

namespace Database\Seeders;

use App\Enums\BillingInterval;
use App\Enums\PackageStatus;
use App\Enums\PlanTier;
use App\Models\SubscriptionPlan;
use Illuminate\Database\Seeder;

/**
 * Basic (FREE tier), Plus and Premium plans. Prices are USD minor units per BILLING_AND_SUBSCRIPTIONS.md
 * (ADR-004: one currency per row; the VND display prices are not stored). Quotas live in config/exam.php plan_quotas.
 * Idempotent: rows are matched on code.
 */
class SubscriptionPlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            ['basic', PlanTier::FREE, 'Basic', null, 0],
            ['plus-monthly', PlanTier::PLUS, 'Plus', BillingInterval::MONTHLY, 499],
            ['plus-yearly', PlanTier::PLUS, 'Plus', BillingInterval::YEARLY, 4999],
            ['premium-monthly', PlanTier::PREMIUM, 'Premium', BillingInterval::MONTHLY, 999],
            ['premium-yearly', PlanTier::PREMIUM, 'Premium', BillingInterval::YEARLY, 9999],
        ];

        foreach ($plans as $order => [$code, $tier, $name, $interval, $price]) {
            SubscriptionPlan::updateOrCreate(['code' => $code], [
                'tier' => $tier,
                'name' => $name,
                'billing_interval' => $interval,
                'price_amount' => $price,
                'currency' => 'USD',
                'status' => PackageStatus::ACTIVE,
                'display_order' => $order,
            ]);
        }
    }
}
