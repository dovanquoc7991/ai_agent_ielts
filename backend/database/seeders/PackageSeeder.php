<?php

namespace Database\Seeders;

use App\Enums\DurationUnit;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Enums\PlanTier;
use App\Models\Package;
use Illuminate\Database\Seeder;

/**
 * Local sample catalogue. Subscriptions only (ADR-018 proposed): time packages carry a plan tier (1 and 3 months PLUS,
 * 1 year PREMIUM); TEST_QUANTITY and HYBRID samples are kept but INACTIVE. Idempotent by slug: a re-run only
 * re-applies `tier` and `status` to existing rows; other fields and features are set on first creation only.
 */
class PackageSeeder extends Seeder
{
    public function run(): void
    {
        $common = ['Full-length mock tests', 'Instant access after payment confirmation', 'Progress tracking'];

        $samples = [
            ['sample-5-tests', 'Starter 5 Tests', PackageType::TEST_QUANTITY, 1900, null, 5, false, null, null, PackageStatus::INACTIVE, false, 10, null],
            ['sample-20-tests', '20 Tests Pack', PackageType::TEST_QUANTITY, 5900, 7900, 20, false, null, null, PackageStatus::INACTIVE, true, 20, null],
            ['sample-monthly-1', '1 Month Unlimited', PackageType::MONTHLY, 2900, null, null, true, 1, DurationUnit::MONTH, PackageStatus::ACTIVE, false, 30, PlanTier::PLUS],
            ['sample-monthly-3', '3 Months Unlimited', PackageType::MONTHLY, 6900, 8700, null, true, 3, DurationUnit::MONTH, PackageStatus::ACTIVE, true, 40, PlanTier::PLUS],
            ['sample-yearly-1', '1 Year Unlimited', PackageType::YEARLY, 19900, 34800, null, true, 1, DurationUnit::YEAR, PackageStatus::ACTIVE, false, 50, PlanTier::PREMIUM],
            ['sample-hybrid-10-1m', '10 Tests + 1 Month', PackageType::HYBRID, 3900, null, 10, false, 1, DurationUnit::MONTH, PackageStatus::INACTIVE, false, 60, null],
            ['sample-hybrid-unlimited-1y', 'Unlimited + 1 Year', PackageType::HYBRID, 24900, 39900, null, true, 1, DurationUnit::YEAR, PackageStatus::INACTIVE, true, 70, null],
            ['sample-draft', 'Sample Draft Package', PackageType::TEST_QUANTITY, 1000, null, 3, false, null, null, PackageStatus::DRAFT, false, 80, null],
            ['sample-inactive', 'Sample Inactive Package', PackageType::MONTHLY, 1500, null, null, true, 1, DurationUnit::MONTH, PackageStatus::INACTIVE, false, 90, PlanTier::PLUS],
        ];

        foreach ($samples as [$slug, $name, $type, $price, $orig, $tests, $unlimited, $vv, $vu, $status, $featured, $order, $tier]) {
            $package = Package::withTrashed()->firstOrNew(['slug' => $slug]);

            if ($package->exists) {
                $package->update(['tier' => $tier, 'status' => $status]);

                continue;
            }

            $package->fill([
                'name' => $name,
                'short_description' => 'Sample package for local development.',
                'description' => 'Sample data, not for production.',
                'type' => $type,
                'tier' => $tier,
                'price_amount' => $price,
                'original_price_amount' => $orig,
                'currency' => 'USD',
                'tests_total' => $tests,
                'unlimited_tests' => $unlimited,
                'validity_value' => $vv,
                'validity_unit' => $vu,
                'status' => $status,
                'is_featured' => $featured,
                'display_order' => $order,
                'max_quantity_per_order' => $type === PackageType::TEST_QUANTITY ? 5 : 1,
                'usage_restrictions' => 'Personal use only. Access starts when payment is confirmed.',
            ])->save();

            foreach ($common as $i => $label) {
                $package->features()->create(['label' => $label, 'sort_order' => $i, 'is_highlight' => $i === 0]);
            }
        }
    }
}
