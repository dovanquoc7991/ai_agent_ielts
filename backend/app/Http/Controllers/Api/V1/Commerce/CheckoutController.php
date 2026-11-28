<?php

namespace App\Http\Controllers\Api\V1\Commerce;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Commerce\CheckoutRequest;
use App\Http\Resources\Api\V1\OrderResource;
use App\Services\Orders\CheckoutService;
use Illuminate\Http\JsonResponse;

class CheckoutController extends Controller
{
    /**
     * 201 on creation, 200 + `Idempotent-Replayed: true` when the Idempotency-Key already produced an order.
     * Middleware (routes): auth, account.active, ensure.verified, throttle:checkout.
     */
    public function __invoke(CheckoutRequest $request, CheckoutService $checkout): JsonResponse
    {
        $result = $checkout->checkout(
            $request->user(),
            $request->validated('payment_method'),
            $request->idempotencyKey(),
            $request->validated('expected_total.amount'),
            $request->validated('expected_total.currency'),
            $request,
        );

        $response = (new OrderResource($result->order->loadMissing(['items', 'payments'])))->detailed()
            ->response()->setStatusCode($result->replayed ? 200 : 201)
            ->header('Cache-Control', 'no-store, private');

        return $result->replayed ? $response->header('Idempotent-Replayed', 'true') : $response;
    }
}
