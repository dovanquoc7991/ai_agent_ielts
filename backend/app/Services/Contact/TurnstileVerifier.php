<?php

namespace App\Services\Contact;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Cloudflare Turnstile server-side check (ADR-011). Enabled only when a secret is configured.
 * Fails closed: any network/HTTP problem counts as "not verified". Never logs the token or visitor data.
 */
class TurnstileVerifier
{
    public const ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

    public function enabled(): bool
    {
        return filled(config('services.turnstile.secret'));
    }

    public function verify(string $token, ?string $ip): bool
    {
        try {
            $response = Http::asForm()->timeout(5)->post(self::ENDPOINT, array_filter([
                'secret' => (string) config('services.turnstile.secret'),
                'response' => $token,
                'remoteip' => $ip,
            ]));
        } catch (ConnectionException) {
            Log::warning('Turnstile verification unavailable; contact message rejected.', ['reason' => 'connection_failed']);

            return false;
        }

        if (! $response->successful()) {
            Log::warning('Turnstile verification unavailable; contact message rejected.', ['reason' => 'http_error', 'status' => $response->status()]);

            return false;
        }

        if ($response->json('success') !== true) {
            $codes = array_values(array_filter((array) $response->json('error-codes', []), 'is_string'));
            if (array_intersect($codes, ['invalid-input-secret', 'missing-input-secret']) !== []) {
                // Server misconfiguration, not a visitor problem: log only Cloudflare's error codes.
                Log::warning('Turnstile secret rejected by Cloudflare; check TURNSTILE_SECRET_KEY.', ['error_codes' => $codes]);
            }

            return false;
        }

        // Production only: the token must have been issued for the SPA's own hostname (ADR-011).
        if (app()->environment('production')) {
            $expected = parse_url((string) config('site.frontend_url'), PHP_URL_HOST);
            $hostname = $response->json('hostname');

            return is_string($expected) && $expected !== '' && is_string($hostname)
                && strcasecmp($hostname, $expected) === 0;
        }

        return true;
    }
}
