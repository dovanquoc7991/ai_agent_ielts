<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\PaymentTransaction;
use App\Models\RefundRequest;
use App\Services\Payments\RefundRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RefundRequestController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'string', 'in:REQUESTED,APPROVED,REJECTED,REFUNDED'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $query = RefundRequest::query()->with(['payment.plan', 'user:id,name,email', 'requester:id,name,email', 'reviewer:id,name,email']);
        if (isset($data['status'])) {
            $query->where('status', $data['status']);
        }
        $page = $query->orderByDesc('id')->paginate($data['per_page'] ?? 25);

        return response()->json([
            'data' => $page->getCollection()->map(fn (RefundRequest $refund) => $this->present($refund))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request, RefundRequestService $refunds): JsonResponse
    {
        $data = $request->validate([
            'payment_id' => ['required', 'string', 'size:26'],
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
            'amount' => ['sometimes', 'integer', 'min:1'],
        ]);
        $payment = PaymentTransaction::query()->where('public_id', $data['payment_id'])->firstOrFail();
        $refund = $refunds->request(
            $payment,
            $payment->user,
            $request->user(),
            $data['amount'] ?? null,
            $data['reason'],
            'ADMIN',
            $request,
        );

        return response()->json(['data' => $this->present($refund->load('user', 'requester', 'payment.plan'))], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function approve(Request $request, string $id, RefundRequestService $refunds): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['sometimes', 'integer', 'min:1'],
            'note' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ]);
        $refund = RefundRequest::query()->where('public_id', $id)->firstOrFail();

        return response()->json(['data' => $this->present(
            $refunds->approve($refund, $request->user(), $data['amount'] ?? null, $data['note'] ?? null, $request)
                ->load('user', 'requester', 'reviewer', 'payment.plan'),
        )])->header('Cache-Control', 'no-store, private');
    }

    public function reject(Request $request, string $id, RefundRequestService $refunds): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']]);
        $refund = RefundRequest::query()->where('public_id', $id)->firstOrFail();

        return response()->json(['data' => $this->present(
            $refunds->reject($refund, $request->user(), $data['note'], $request)
                ->load('user', 'requester', 'reviewer', 'payment.plan'),
        )])->header('Cache-Control', 'no-store, private');
    }

    public function complete(Request $request, string $id, RefundRequestService $refunds): JsonResponse
    {
        $data = $request->validate([
            'provider_refund_reference' => ['required', 'string', 'max:128'],
        ]);
        $refund = RefundRequest::query()->where('public_id', $id)->firstOrFail();

        return response()->json(['data' => $this->present(
            $refunds->markRefunded($refund, $request->user(), $data['provider_refund_reference'], $request)
                ->load('user', 'requester', 'reviewer', 'payment.plan'),
        )])->header('Cache-Control', 'no-store, private');
    }

    private function present(RefundRequest $refund): array
    {
        return [
            'id' => $refund->public_id,
            'user' => ['id' => $refund->user->id, 'name' => $refund->user->name, 'email' => $refund->user->email],
            'requested_by' => $refund->requester ? ['id' => $refund->requester->id, 'name' => $refund->requester->name] : null,
            'source' => $refund->source,
            'payment' => [
                'id' => $refund->payment->public_id,
                'status' => $refund->payment->status->value,
                'amount' => (int) $refund->payment->amount,
                'currency' => $refund->payment->currency,
                'refunded_amount' => (int) $refund->payment->refunded_amount,
                'plan' => ['code' => $refund->payment->plan->code, 'name' => $refund->payment->plan->name],
            ],
            'reason' => $refund->reason,
            'status' => $refund->status->value,
            'requested_amount' => (int) $refund->requested_amount,
            'approved_amount' => $refund->approved_amount === null ? null : (int) $refund->approved_amount,
            'reviewed_by' => $refund->reviewer ? ['id' => $refund->reviewer->id, 'name' => $refund->reviewer->name] : null,
            'reviewed_at' => $refund->reviewed_at?->toIso8601String(),
            'admin_note' => $refund->admin_note,
            'provider_refund_reference' => $refund->provider_refund_reference,
            'refunded_at' => $refund->refunded_at?->toIso8601String(),
            'created_at' => $refund->created_at?->toIso8601String(),
        ];
    }
}
