<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Models\PaymentTransaction;
use App\Models\RefundRequest;
use App\Services\Payments\RefundRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentTransactionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $page = PaymentTransaction::query()->where('user_id', $request->user()->id)->with('plan')
            ->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (PaymentTransaction $payment) => $this->present($payment))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ])->header('Cache-Control', 'no-store, private');
    }

    public function refunds(Request $request): JsonResponse
    {
        $page = RefundRequest::query()->where('user_id', $request->user()->id)->with('payment.plan')
            ->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (RefundRequest $refund) => $this->presentRefund($refund))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ])
            ->header('Cache-Control', 'no-store, private');
    }

    public function requestRefund(Request $request, string $paymentId, RefundRequestService $refunds): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
            'amount' => ['sometimes', 'integer', 'min:1'],
        ]);
        $payment = PaymentTransaction::query()->where('user_id', $request->user()->id)
            ->where('public_id', $paymentId)->firstOrFail();
        $refund = $refunds->request(
            $payment,
            $request->user(),
            $request->user(),
            $data['amount'] ?? null,
            $data['reason'],
            'CUSTOMER',
            $request,
        );

        return response()->json(['data' => $this->presentRefund($refund)], 201);
    }

    private function present(PaymentTransaction $payment): array
    {
        return [
            'id' => $payment->public_id,
            'plan' => ['code' => $payment->plan->code, 'name' => $payment->plan->name, 'tier' => $payment->plan->tier->value],
            'status' => $payment->status->value,
            'provider' => $payment->provider,
            'payment_method' => $payment->provider_method,
            'amount' => (int) $payment->amount,
            'currency' => $payment->currency,
            'refunded_amount' => (int) $payment->refunded_amount,
            'paid_at' => $payment->paid_at?->toIso8601String(),
            'created_at' => $payment->created_at?->toIso8601String(),
        ];
    }

    private function presentRefund(RefundRequest $refund): array
    {
        return [
            'id' => $refund->public_id,
            'payment_id' => $refund->payment->public_id,
            'payment_status' => $refund->payment->status->value,
            'currency' => $refund->payment->currency,
            'reason' => $refund->reason,
            'status' => $refund->status->value,
            'requested_amount' => (int) $refund->requested_amount,
            'approved_amount' => $refund->approved_amount === null ? null : (int) $refund->approved_amount,
            'refunded_at' => $refund->refunded_at?->toIso8601String(),
            'created_at' => $refund->created_at?->toIso8601String(),
        ];
    }
}
