<?php

namespace App\Services\Pricing;

use App\Models\CouponCode;
use App\Models\Package;
use App\Models\User;
use App\Models\WebsiteSetting;

/** Server-side pricing. The client only ever supplies package ids, quantities and a coupon code. */
class PricingService
{
    public function __construct(private readonly CouponService $coupons) {}

    /** Currency of the store (decision #2): the public `currency` setting, default USD. */
    public function currency(): string
    {
        $c = WebsiteSetting::publicMap()['currency'] ?? null;

        return is_string($c) && preg_match('/^[A-Za-z]{3}$/', $c) ? strtoupper($c) : 'USD';
    }

    /**
     * @param  iterable<array{0: Package, 1: int}>  $items  [package, quantity] pairs
     *
     * @throws CouponRejectedException when a coupon is given but cannot be applied
     */
    public function quote(iterable $items, User $user, ?CouponCode $coupon = null): PricingResult
    {
        $lines = [];
        $subtotal = 0;
        $eligible = [];
        foreach ($items as [$package, $qty]) {
            $qty = max(1, (int) $qty);
            $line = $package->price_amount * $qty;
            $lines[] = new PricingLine($package, $qty, $package->price_amount, $package->original_price_amount, $line);
            $subtotal += $line;
            $eligible[$package->id] = ($eligible[$package->id] ?? 0) + $line;
        }

        $discount = $coupon && $subtotal > 0 ? $this->coupons->discountFor($coupon, $user, $eligible) : 0;
        // A coupon on an empty basis is still validated for existence/limits only when there is something to price.
        $discount = min($discount, $subtotal);

        return new PricingResult($lines, $this->currency(), $subtotal, $discount, max(0, $subtotal - $discount), $coupon);
    }
}
