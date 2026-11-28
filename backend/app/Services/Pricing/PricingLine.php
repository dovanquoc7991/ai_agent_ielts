<?php

namespace App\Services\Pricing;

use App\Models\Package;

/** One priced line. Amounts are integer minor units computed from the LIVE package price, never from the client. */
final class PricingLine
{
    public function __construct(
        public readonly Package $package,
        public readonly int $quantity,
        public readonly int $unitAmount,
        public readonly ?int $originalUnitAmount,
        public readonly int $lineTotalAmount,
    ) {}
}
