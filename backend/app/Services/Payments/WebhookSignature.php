<?php

namespace App\Services\Payments;

/**
 * Webhook authentication: signature = hex(HMAC-SHA256(secret, "{timestamp}.{rawBody}")), sent as
 *   X-Webhook-Timestamp: <unix seconds>
 *   X-Webhook-Signature: <hex>   (an optional "sha256=" prefix is accepted)
 * The timestamp must be within the configured tolerance (replay window); event ids make replays idempotent anyway.
 */
final class WebhookSignature
{
    public static function sign(string $secret, string $timestamp, string $rawBody): string
    {
        return hash_hmac('sha256', $timestamp.'.'.$rawBody, $secret);
    }

    public static function verify(string $secret, ?string $timestamp, ?string $signature, string $rawBody, ?int $now = null): bool
    {
        if ($secret === '' || $timestamp === null || $signature === null || ! ctype_digit($timestamp)) {
            return false;
        }
        $tolerance = (int) config('payments.webhook_tolerance', 300);
        if (abs(($now ?? time()) - (int) $timestamp) > $tolerance) {
            return false;
        }
        $signature = strtolower(str_starts_with($signature, 'sha256=') ? substr($signature, 7) : $signature);

        return hash_equals(self::sign($secret, $timestamp, $rawBody), $signature);
    }
}
