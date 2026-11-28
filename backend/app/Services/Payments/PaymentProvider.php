<?php

namespace App\Services\Payments;

use App\Models\Order;
use App\Models\Payment;

/**
 * A payment channel, independent of order logic. Providers only (a) create/describe a payment for an order and
 * (b) translate their callbacks into a WebhookEvent. They NEVER change order or entitlement state: every status
 * change goes through PaymentConfirmationService.
 */
interface PaymentProvider
{
    /** Stable id stored in payments.provider and used in the webhook URL (e.g. "manual", "test"). */
    public function key(): string;

    public function label(): string;

    public function description(): string;

    /** payments.method value (e.g. "bank_transfer"). */
    public function method(): string;

    /** True for simulations. Test providers are hard-blocked in production by the registry. */
    public function isTest(): bool;

    /** Configured and allowed in the current environment. Disabled providers are invisible and unusable. */
    public function isEnabled(): bool;

    /** True when an admin may confirm a PENDING payment of this provider by hand. */
    public function allowsAdminConfirmation(): bool;

    /**
     * Prepare a freshly created PENDING payment (no network calls inside the checkout transaction for the
     * built-in providers). Returns payment attribute overrides, e.g. ['provider_reference' => '...'].
     *
     * @return array<string, mixed>
     */
    public function initiate(Order $order, Payment $payment): array;

    /**
     * Customer-facing payment instructions, only for the authenticated order payload.
     *
     * @return array{text: ?string, fields: list<array{label: string, value: string}>}|null
     */
    public function instructions(Order $order, Payment $payment): ?array;

    /** HMAC secret for webhooks; null = this provider has no webhook (endpoint disabled). */
    public function webhookSecret(): ?string;

    /**
     * Translate a (signature-verified) webhook body into a normalized event.
     *
     * @param  array<string, mixed>  $body
     *
     * @throws \InvalidArgumentException for malformed bodies
     */
    public function parseWebhook(array $body): WebhookEvent;
}
