<?php

namespace App\Services\Payments;

use App\Models\User;
use Illuminate\Http\Request;

/** Who/what is asking for a payment status change. */
final class PaymentConfirmationContext
{
    public const SOURCE_WEBHOOK = 'webhook';

    public const SOURCE_TEST_PROVIDER = 'test_provider';

    public const SOURCE_ADMIN = 'admin';

    public const SOURCE_CUSTOMER = 'customer';

    /**
     * @param  string|null  $eventId  provider event id; makes the call idempotent via unique (provider, event_id)
     * @param  array<string, mixed>  $payload  whitelisted event data stored in the ledger
     * @param  int|null  $amount  amount asserted by the provider (must equal the payment amount)
     * @param  int|null  $refundAmount  refunded amount asserted by the provider (null = full)
     * @param  bool  $allowConsumedRefund  admin decision: revoke even if tests were consumed (decision #7)
     */
    public function __construct(
        public readonly string $source,
        public readonly ?string $eventId = null,
        public readonly ?User $actor = null,
        public readonly ?string $providerReference = null,
        public readonly ?int $amount = null,
        public readonly ?string $currency = null,
        public readonly array $payload = [],
        public readonly ?string $reason = null,
        public readonly ?int $refundAmount = null,
        public readonly bool $allowConsumedRefund = false,
        public readonly bool $signatureValid = false,
        public readonly ?Request $request = null,
    ) {}
}
