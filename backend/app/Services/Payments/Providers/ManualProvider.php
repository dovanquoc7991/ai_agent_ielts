<?php

namespace App\Services\Payments\Providers;

use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\Payment;
use App\Models\WebsiteSetting;
use App\Services\Payments\PaymentProvider;
use App\Services\Payments\WebhookEvent;
use InvalidArgumentException;

/**
 * Bank transfer, confirmed by an admin (decision #9). The order waits PENDING; the payment reference quoted by
 * the customer is the order number. Instructions are free text in PRIVATE website settings (never exposed by
 * /settings/public), returned only inside the authenticated order payload. Nothing is ever invented.
 */
class ManualProvider implements PaymentProvider
{
    public const TEXT_KEYS = ['payment_manual_instructions', 'bank_transfer_instructions'];

    public const FIELDS_KEY = 'payment_manual_instruction_fields';

    public function key(): string
    {
        return 'manual';
    }

    public function label(): string
    {
        return 'Bank transfer';
    }

    public function description(): string
    {
        return 'Pay by bank transfer. We confirm your payment manually, then activate your access.';
    }

    public function method(): string
    {
        return 'bank_transfer';
    }

    public function isTest(): bool
    {
        return false;
    }

    public function isEnabled(): bool
    {
        return (bool) config('payments.providers.manual.enabled', true);
    }

    public function allowsAdminConfirmation(): bool
    {
        return true;
    }

    public function initiate(Order $order, Payment $payment): array
    {
        return []; // nothing to prepare: the order waits for an admin
    }

    public function instructions(Order $order, Payment $payment): ?array
    {
        if ($payment->status !== PaymentStatus::PENDING || $payment->amount <= 0) {
            return null;
        }

        $text = null;
        foreach (self::TEXT_KEYS as $key) {
            $v = WebsiteSetting::query()->where('key', $key)->value('value');
            if (is_string($v) && trim($v) !== '') {
                $text = trim($v);
                break;
            }
        }

        $fields = [];
        $raw = WebsiteSetting::query()->where('key', self::FIELDS_KEY)->value('value');
        if (is_array($raw)) {
            foreach ($raw as $f) {
                if (is_array($f) && is_string($f['label'] ?? null) && is_string($f['value'] ?? null)
                    && trim($f['label']) !== '' && trim($f['value']) !== '') {
                    $fields[] = ['label' => trim($f['label']), 'value' => trim($f['value'])];
                }
            }
        }

        // Not configured by the admin yet: no instructions (the UI tells the customer to contact support).
        return $text === null && $fields === [] ? null : ['text' => $text, 'fields' => $fields];
    }

    public function webhookSecret(): ?string
    {
        return null; // no automated callbacks: an admin confirms
    }

    public function parseWebhook(array $body): WebhookEvent
    {
        throw new InvalidArgumentException('The manual provider has no webhooks.');
    }
}
