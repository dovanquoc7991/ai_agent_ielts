<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\OrderResource;
use App\Models\Payment;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Services\Payments\PaymentProviderRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentConfirmationController extends Controller
{
    /**
     * Admin verifies a manual (bank transfer) payment. Same confirmation service as webhooks: one transaction,
     * exactly one entitlement set, audit logged. Idempotent: confirming an already paid payment is a no-op.
     * Routes: auth:sanctum, account.active, role:ADMIN, throttle:admin-confirm.
     */
    public function confirm(Request $request, string $publicId, PaymentProviderRegistry $registry, PaymentConfirmationService $confirmation): JsonResponse
    {
        $data = $request->validate([
            'provider_reference' => ['nullable', 'string', 'max:128'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $payment = Payment::query()->where('public_id', $publicId)->firstOrFail();
        $provider = $registry->find($payment->provider);
        if (! $provider || ! $provider->allowsAdminConfirmation()
            || ($provider->isTest() && (app()->environment('production') || ! $provider->isEnabled()))) {
            throw ApiProblemException::conflict('not_confirmable', 'This payment cannot be confirmed manually.');
        }

        $result = $confirmation->confirmPaid($payment, new PaymentConfirmationContext(
            source: PaymentConfirmationContext::SOURCE_ADMIN,
            actor: $request->user(),
            providerReference: $data['provider_reference'] ?? null,
            reason: $data['note'] ?? null,
            request: $request,
        ));

        $order = $result->order->load(['items', 'payments']);

        return response()->json([
            'data' => (new OrderResource($order))->detailed()->resolve(),
            'meta' => ['outcome' => $result->outcome, 'already_confirmed' => ! $result->applied(), 'entitlements_granted' => $result->entitlementsGranted],
        ]);
    }
}
