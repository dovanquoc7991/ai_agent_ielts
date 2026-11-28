<?php

namespace App\Http\Controllers\Api\V1\Webhooks;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Services\Payments\PaymentProviderRegistry;
use App\Services\Payments\WebhookSignature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/**
 * POST /api/v1/webhooks/payments/{provider}. Server-to-server: no session, no CSRF, no user.
 * Disabled (404) unless the provider is enabled AND has a configured HMAC secret. The signature is verified over
 * the RAW body before anything is parsed or stored; invalid signatures are never written to the event ledger
 * (so an attacker cannot burn legitimate event ids).
 */
class PaymentWebhookController extends Controller
{
    private const MAX_BODY_BYTES = 65536;

    public function __invoke(Request $request, string $provider, PaymentProviderRegistry $registry, PaymentConfirmationService $confirmation): JsonResponse
    {
        $p = $registry->enabledOrNull($provider);
        $secret = $p?->webhookSecret();
        if (! $p || ! $secret) {
            abort(404); // unknown, disabled, blocked in production, or no secret configured
        }

        $raw = (string) $request->getContent();
        abort_if(strlen($raw) > self::MAX_BODY_BYTES, 413, 'Payload too large.');

        if (! WebhookSignature::verify($secret, $request->header('X-Webhook-Timestamp'), $request->header('X-Webhook-Signature'), $raw)) {
            Log::warning('payment webhook rejected: invalid signature', ['provider' => $provider, 'ip' => $request->ip()]);
            abort(401, 'Invalid webhook signature.');
        }

        $body = json_decode($raw, true);
        if (! is_array($body)) {
            throw ValidationException::withMessages(['body' => ['The webhook body must be a JSON object.']]);
        }
        try {
            $event = $p->parseWebhook($body);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['event' => [$e->getMessage()]]);
        }

        $payment = Payment::query()->where('provider', $provider)->where(function ($q) use ($event) {
            $event->paymentPublicId !== null
                ? $q->where('public_id', $event->paymentPublicId)
                : $q->where('provider_reference', $event->providerReference);
        })->first();
        abort_if($payment === null, 404);

        $result = $confirmation->transition($payment, $event->target, new PaymentConfirmationContext(
            source: PaymentConfirmationContext::SOURCE_WEBHOOK,
            eventId: $event->eventId,
            providerReference: $event->providerReference,
            amount: $event->amount,
            currency: $event->currency,
            payload: $event->payload,
            reason: $event->reason,
            refundAmount: $event->refundAmount,
            signatureValid: true,
            request: $request,
        ));

        return response()->json(['data' => [
            'status' => $result->outcome,
            'payment_id' => $result->payment->public_id,
            'payment_status' => $result->payment->status->value,
            'order_status' => $result->order->status->value,
        ]]);
    }
}
