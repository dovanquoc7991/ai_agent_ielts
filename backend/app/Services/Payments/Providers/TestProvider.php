<?php

namespace App\Services\Payments\Providers;

use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\Payment;
use App\Services\Payments\PaymentProvider;
use App\Services\Payments\ProviderUnavailableException;
use App\Services\Payments\WebhookEvent;
use InvalidArgumentException;

/**
 * Clearly labelled simulation (decision #9). Config-gated by PAYMENTS_TEST_PROVIDER_ENABLED and HARD-BLOCKED
 * whenever app.env is production, regardless of config. Every payment it creates carries is_test = true.
 * Its webhook mimics a real gateway: signed JSON, replayed through the same confirmation service.
 */
class TestProvider implements PaymentProvider
{
    private const TYPES = [
        'payment.succeeded' => PaymentStatus::PAID,
        'payment.failed' => PaymentStatus::FAILED,
        'payment.cancelled' => PaymentStatus::CANCELLED,
        'payment.refunded' => PaymentStatus::REFUNDED,
    ];

    public function key(): string
    {
        return 'test';
    }

    public function label(): string
    {
        return 'Test payment';
    }

    public function description(): string
    {
        return 'For testing only. No real payment is taken.';
    }

    public function method(): string
    {
        return 'test';
    }

    public function isTest(): bool
    {
        return true;
    }

    public function isEnabled(): bool
    {
        return (bool) config('payments.providers.test.enabled', false) && ! app()->environment('production');
    }

    public function allowsAdminConfirmation(): bool
    {
        return true;
    }

    public function initiate(Order $order, Payment $payment): array
    {
        $this->guard();

        return ['provider_reference' => 'TEST-'.$payment->public_id];
    }

    public function instructions(Order $order, Payment $payment): ?array
    {
        if ($payment->status !== PaymentStatus::PENDING) {
            return null;
        }

        return ['text' => 'Test mode: no real payment is taken. Complete this test payment from the order page.', 'fields' => []];
    }

    public function webhookSecret(): ?string
    {
        if (! $this->isEnabled()) {
            return null;
        }
        $secret = config('payments.providers.test.webhook_secret');

        return is_string($secret) && $secret !== '' ? $secret : null;
    }

    public function parseWebhook(array $body): WebhookEvent
    {
        $this->guard();

        $eventId = $body['event_id'] ?? null;
        $type = $body['type'] ?? null;
        if (! is_string($eventId) || $eventId === '' || strlen($eventId) > 128) {
            throw new InvalidArgumentException('event_id is required (max 128 characters).');
        }
        if (! is_string($type) || ! isset(self::TYPES[$type])) {
            throw new InvalidArgumentException('type must be one of: '.implode(', ', array_keys(self::TYPES)).'.');
        }
        $paymentId = $body['payment_id'] ?? null;
        $reference = $body['provider_reference'] ?? null;
        if ((! is_string($paymentId) || strlen($paymentId) !== 26) && (! is_string($reference) || $reference === '')) {
            throw new InvalidArgumentException('payment_id or provider_reference is required.');
        }
        foreach (['amount', 'refund_amount'] as $k) {
            if (isset($body[$k]) && (! is_int($body[$k]) || $body[$k] < 0)) {
                throw new InvalidArgumentException("{$k} must be a non-negative integer (minor units).");
            }
        }
        $currency = isset($body['currency']) && is_string($body['currency']) ? strtoupper(substr($body['currency'], 0, 3)) : null;
        $reason = isset($body['reason']) && is_string($body['reason']) ? substr($body['reason'], 0, 255) : null;

        return new WebhookEvent(
            eventId: $eventId,
            type: $type,
            target: self::TYPES[$type],
            paymentPublicId: is_string($paymentId) ? $paymentId : null,
            providerReference: is_string($reference) ? substr($reference, 0, 128) : null,
            amount: $body['amount'] ?? null,
            currency: $currency,
            payload: array_filter([
                'event_id' => $eventId, 'type' => $type, 'payment_id' => $paymentId, 'provider_reference' => $reference,
                'amount' => $body['amount'] ?? null, 'currency' => $currency, 'refund_amount' => $body['refund_amount'] ?? null,
            ], fn ($v) => $v !== null),
            reason: $reason,
            refundAmount: $body['refund_amount'] ?? null,
        );
    }

    /** Defence in depth: even if the registry were bypassed, a production app never runs the test provider. */
    private function guard(): void
    {
        if (app()->environment('production')) {
            throw new ProviderUnavailableException($this->key());
        }
    }
}
