<?php

namespace App\Services\Pricing;

use RuntimeException;

/**
 * A coupon cannot be applied. `reason` is the machine-readable API reason (coupon_invalid | coupon_already_used);
 * `detail` is the internal cause (never sent to clients, so codes cannot be enumerated).
 */
class CouponRejectedException extends RuntimeException
{
    public const NOT_FOUND = 'not_found';

    public const INACTIVE = 'inactive';

    public const NOT_STARTED = 'not_started';

    public const EXPIRED = 'expired';

    public const TOTAL_LIMIT = 'usage_limit_reached';

    public const PER_USER_LIMIT = 'per_user_limit';

    public const MIN_ORDER = 'min_order_amount';

    public const NOT_APPLICABLE = 'not_applicable';

    public function __construct(public readonly string $detail, public readonly string $reason = 'coupon_invalid')
    {
        parent::__construct($reason === 'coupon_already_used'
            ? "You've already used this code."
            : "This code isn't valid or has expired.");
    }
}
