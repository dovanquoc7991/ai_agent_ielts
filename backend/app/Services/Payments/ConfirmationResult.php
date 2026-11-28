<?php

namespace App\Services\Payments;

use App\Models\Order;
use App\Models\Payment;

final class ConfirmationResult
{
    public const PROCESSED = 'processed';

    public const DUPLICATE = 'duplicate';

    public const IGNORED = 'ignored';

    public const NEEDS_REVIEW = 'needs_review';

    public function __construct(
        public readonly string $outcome,
        public readonly Payment $payment,
        public readonly Order $order,
        public readonly int $entitlementsGranted = 0,
    ) {}

    /** True when this call changed state. */
    public function applied(): bool
    {
        return $this->outcome === self::PROCESSED;
    }
}
