<?php

namespace App\Http\Controllers\Api\V1\Commerce;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\OrderResource;
use App\Models\Payment;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Services\Payments\PaymentProviderRegistry;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TestPaymentController extends Controller
{
    /**
     * POST /payments/{id}/test-complete {outcome: success|failure}. Simulates the gateway callback of the TEST
     * provider for the caller's own payment, through the same confirmation service. 404 whenever the test
     * provider is not enabled (always in production), so it can never complete a real payment.
     */
    public function complete(Request $request, string $publicId, PaymentProviderRegistry $registry, PaymentConfirmationService $confirmation): OrderResource
    {
        $outcome = $request->validate(['outcome' => ['sometimes', Rule::in(['success', 'failure'])]])['outcome'] ?? 'success';

        abort_if($registry->enabledOrNull('test') === null, 404);
        $payment = Payment::query()->where('user_id', $request->user()->id)->where('public_id', $publicId)
            ->where('provider', 'test')->where('is_test', true)->firstOrFail();

        $ctx = new PaymentConfirmationContext(
            source: PaymentConfirmationContext::SOURCE_TEST_PROVIDER,
            eventId: "test-complete:{$payment->public_id}:{$outcome}",
            actor: $request->user(),
            reason: $outcome === 'failure' ? 'Simulated failure (test provider).' : null,
            request: $request,
        );
        $result = $outcome === 'success' ? $confirmation->confirmPaid($payment, $ctx) : $confirmation->markFailed($payment, $ctx);

        return (new OrderResource($result->order->load(['items', 'payments'])))->detailed();
    }
}
