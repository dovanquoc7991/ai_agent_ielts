<?php

namespace App\Services\Pricing;

use App\Models\CouponCode;

final class PricingResult
{
    /** @param list<PricingLine> $lines */
    public function __construct(
        public readonly array $lines,
        public readonly string $currency,
        public readonly int $subtotal,
        public readonly int $discount,
        public readonly int $total,
        public readonly ?CouponCode $coupon,
    ) {}

    public function requiresPayment(): bool
    {
        return $this->total > 0;
    }
}
