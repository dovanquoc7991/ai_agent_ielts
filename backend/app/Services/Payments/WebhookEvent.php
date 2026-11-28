<?php

namespace App\Services\Payments;

use App\Enums\PaymentStatus;

/** Provider-agnostic, already-validated webhook event. `payload` holds only whitelisted, non-sensitive keys. */
final class WebhookEvent
{
    /** @param array<string, mixed> $payload */
    public function __construct(
        public readonly string $eventId,
        public readonly string $type,
        public readonly PaymentStatus $target,
        public readonly ?string $paymentPublicId,
        public readonly ?string $providerReference,
        public readonly ?int $amount,
        public readonly ?string $currency,
        public readonly array $payload = [],
        public readonly ?string $reason = null,
        public readonly ?int $refundAmount = null,
    ) {}
}
