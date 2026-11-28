<?php

namespace App\Services\Pricing;

use App\Enums\CouponRedemptionStatus;
use App\Enums\DiscountType;
use App\Enums\OrderStatus;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Coupon rules (decision #13): one coupon per order, applied to the subtotal, never below zero, per-user limit 1,
 * total usage limit counts PAID orders only (coupon_redemptions are written when an order is paid).
 * Per-user usage additionally counts the user's other PENDING orders holding the same coupon, so one user cannot
 * stack the same single-use coupon on several unpaid orders (a cancelled order frees it again).
 */
class CouponService
{
    public static function normalize(string $code): string
    {
        return strtoupper(trim($code));
    }

    public function find(string $code): ?CouponCode
    {
        $code = self::normalize($code);

        return $code === '' ? null : CouponCode::query()->where('code', $code)->first();
    }

    /**
     * Validate a coupon for a user and a pricing basis.
     *
     * @param  array<int, int>  $eligibleByPackage  package id => line total (minor units)
     * @return int the discount amount in minor units (>= 0, <= subtotal)
     *
     * @throws CouponRejectedException
     */
    public function discountFor(CouponCode $coupon, User $user, array $eligibleByPackage, ?Carbon $now = null): int
    {
        $now ??= now();
        $subtotal = array_sum($eligibleByPackage);

        if (! $coupon->is_active || $coupon->trashed()) {
            throw new CouponRejectedException(CouponRejectedException::INACTIVE);
        }
        if ($coupon->starts_at && $coupon->starts_at->gt($now)) {
            throw new CouponRejectedException(CouponRejectedException::NOT_STARTED);
        }
        if ($coupon->ends_at && $coupon->ends_at->lte($now)) {
            throw new CouponRejectedException(CouponRejectedException::EXPIRED);
        }

        // Usage limits: PAID redemptions only.
        if ($coupon->usage_limit_total !== null) {
            $paid = CouponRedemption::query()->where('coupon_code_id', $coupon->id)
                ->where('status', CouponRedemptionStatus::APPLIED->value)->count();
            if ($paid >= $coupon->usage_limit_total) {
                throw new CouponRejectedException(CouponRejectedException::TOTAL_LIMIT);
            }
        }
        $perUser = $coupon->usage_limit_per_user ?? 1;
        $usedByUser = CouponRedemption::query()->where('coupon_code_id', $coupon->id)->where('user_id', $user->id)
            ->where('status', CouponRedemptionStatus::APPLIED->value)->count();
        $reservedByUser = Order::query()->where('coupon_code_id', $coupon->id)->where('user_id', $user->id)
            ->where('status', OrderStatus::PENDING->value)->count();
        if ($usedByUser + $reservedByUser >= $perUser) {
            throw new CouponRejectedException(CouponRejectedException::PER_USER_LIMIT, 'coupon_already_used');
        }

        if ($coupon->min_order_amount !== null && $subtotal < $coupon->min_order_amount) {
            throw new CouponRejectedException(CouponRejectedException::MIN_ORDER);
        }

        $scope = $coupon->applies_to_package_ids;
        $eligible = $subtotal;
        if (is_array($scope) && $scope !== []) {
            $allowed = array_map('intval', $scope);
            $eligible = array_sum(array_filter($eligibleByPackage, fn ($id) => in_array($id, $allowed, true), ARRAY_FILTER_USE_KEY));
            if ($eligible <= 0) {
                throw new CouponRejectedException(CouponRejectedException::NOT_APPLICABLE);
            }
        }

        $discount = match ($coupon->discount_type) {
            // Integer math, rounded DOWN (the merchant never over-discounts by a fraction of a cent).
            DiscountType::PERCENT => intdiv($eligible * min(100, max(0, $coupon->discount_value)), 100),
            DiscountType::FIXED => min($coupon->discount_value, $eligible),
        };
        if ($coupon->max_discount_amount !== null) {
            $discount = min($discount, $coupon->max_discount_amount);
        }

        // Never below zero: the discount can never exceed what is being discounted.
        return max(0, min($discount, $subtotal));
    }
}
