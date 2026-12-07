<?php

namespace App\Services\Entitlements;

use App\Enums\DurationUnit;
use App\Enums\EntitlementKind;
use App\Enums\PackageType;
use App\Models\OrderItem;
use App\Models\Package;
use Illuminate\Support\Carbon;

/**
 * The entitlement plan is the immutable description of what ONE unit of an order item grants. It is frozen
 * into order_items.entitlement_plan at checkout; activation reads only the snapshot, never the live package.
 */
final class EntitlementPlan
{
    public const VERSION = 1;

    /** Build the snapshot from a live package (checkout time only). */
    public static function fromPackage(Package $p): array
    {
        $hasDuration = $p->validity_value !== null && $p->validity_unit !== null;
        // Subscriptions (B/C) are time-boxed by definition; A and D honour the per-package flag (decision #5).
        $expires = $hasDuration && (
            in_array($p->type, [PackageType::MONTHLY, PackageType::YEARLY], true) || $p->expires_with_duration
        );
        $unlimited = (bool) $p->unlimited_tests;
        $tests = $unlimited ? null : ($p->tests_total !== null ? (int) $p->tests_total : null);

        $keys = $p->relationLoaded('features')
            ? $p->features->pluck('feature_key')->filter()->unique()->values()->all()
            : $p->features()->whereNotNull('feature_key')->pluck('feature_key')->unique()->values()->all();

        return [
            'version' => self::VERSION,
            'kind' => self::kind($tests, $unlimited, $expires)->value,
            'tests_total' => $tests,
            'unlimited_tests' => $unlimited,
            'duration' => $hasDuration ? ['value' => (int) $p->validity_value, 'unit' => $p->validity_unit->value] : null,
            'expires_with_duration' => $expires,
            'feature_keys' => $keys ?: ['*'],
            // Plan tier (ADR-018), copied onto each granted entitlement. Snapshots taken before it have no key.
            'tier' => $p->tier?->value,
        ];
    }

    /** Read the plan of an order item; falls back to the item's own snapshot columns for legacy rows. */
    public static function fromOrderItem(OrderItem $item): array
    {
        $plan = $item->entitlement_plan;
        if (is_array($plan) && ($plan['version'] ?? null) === self::VERSION) {
            return $plan;
        }

        $unlimited = (bool) $item->unlimited_tests;
        $tests = $unlimited ? null : ($item->tests_total !== null ? (int) $item->tests_total : null);
        $hasDuration = $item->validity_value !== null && $item->validity_unit !== null;

        return [
            'version' => self::VERSION,
            'kind' => self::kind($tests, $unlimited, $hasDuration)->value,
            'tests_total' => $tests,
            'unlimited_tests' => $unlimited,
            'duration' => $hasDuration ? ['value' => (int) $item->validity_value, 'unit' => $item->validity_unit->value] : null,
            'expires_with_duration' => $hasDuration,
            'feature_keys' => ['*'],
        ];
    }

    public static function kind(?int $tests, bool $unlimited, bool $expires): EntitlementKind
    {
        $limitedTests = ! $unlimited && $tests !== null;

        return match (true) {
            $limitedTests && $expires => EntitlementKind::HYBRID,
            $expires => EntitlementKind::TIME_ACCESS,
            default => EntitlementKind::TEST_CREDITS,
        };
    }

    public static function addDuration(Carbon $from, int $value, string $unit): Carbon
    {
        $d = $from->copy();

        return match (DurationUnit::from($unit)) {
            DurationUnit::DAY => $d->addDays($value),
            DurationUnit::MONTH => $d->addMonthsNoOverflow($value),
            DurationUnit::YEAR => $d->addYearsNoOverflow($value),
        };
    }
}
