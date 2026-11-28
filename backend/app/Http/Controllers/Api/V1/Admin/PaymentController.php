<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\OrderActionRequest;
use App\Http\Resources\Api\V1\Admin\AdminOrderResource;
use App\Http\Resources\Api\V1\Admin\AdminPaymentResource;
use App\Models\Payment;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Services\Payments\PaymentProviderRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PaymentController extends Controller
{
    /** Filter `status=FAILED` is the "review failed payments" list. */
    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = Payment::query()->with(['order', 'user']);

        foreach (['status', 'provider'] as $f) {
            if (isset($v[$f])) {
                $query->where($f, $v[$f]);
            }
        }
        if (array_key_exists('is_test', $v)) {
            $query->where('is_test', $request->boolean('is_test'));
        }
        if (isset($v['from'])) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if (isset($v['to'])) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('public_id', 'like', $term)->orWhere('provider_reference', 'like', $term)
                ->orWhereHas('order', fn ($o) => $o->where('number', 'like', $term))
                ->orWhereHas('user', fn ($u) => $u->where('email', 'like', $term)));
        }
        $query->orderByDesc('created_at')->orderByDesc('id');

        return AdminPaymentResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminPaymentResource
    {
        $payment = Payment::query()->with(['order', 'user', 'confirmedBy'])->where('public_id', $publicId)->firstOrFail();

        return (new AdminPaymentResource($payment))->detailed();
    }

    /** POST /admin/payments/{id}/fail: admin marks a manual payment FAILED (order stays PENDING). Idempotent. */
    public function fail(OrderActionRequest $request, string $publicId, PaymentProviderRegistry $registry, PaymentConfirmationService $confirmation): JsonResponse
    {
        $payment = Payment::query()->where('public_id', $publicId)->firstOrFail();
        $provider = $registry->find($payment->provider);
        if (! $provider || ! $provider->allowsAdminConfirmation() || ($provider->isTest() && app()->environment('production'))) {
            throw ApiProblemException::conflict('not_confirmable', 'This payment cannot be changed manually.');
        }

        $result = $confirmation->markFailed($payment, new PaymentConfirmationContext(
            source: PaymentConfirmationContext::SOURCE_ADMIN,
            actor: $request->user(),
            reason: $request->validated('reason'),
            request: $request,
        ));

        return response()->json([
            'data' => (new AdminOrderResource($result->order->load(['items', 'payments', 'user'])))->detailed()->resolve(),
            'meta' => ['outcome' => $result->outcome],
        ]);
    }
}
