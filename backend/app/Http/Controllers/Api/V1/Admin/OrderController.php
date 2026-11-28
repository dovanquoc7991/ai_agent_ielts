<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\OrderActionRequest;
use App\Http\Resources\Api\V1\Admin\AdminOrderResource;
use App\Models\Order;
use App\Services\Admin\OrderAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OrderController extends Controller
{
    public function __construct(private readonly OrderAdminService $orders) {}

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = Order::query()->with(['user', 'items', 'payments']);

        foreach (['status', 'payment_status', 'user_id'] as $f) {
            if (isset($v[$f])) {
                $query->where($f, $v[$f]);
            }
        }
        if (isset($v['from'])) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if (isset($v['to'])) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('number', 'like', $term)->orWhere('public_id', 'like', $term)
                ->orWhere('billing_email', 'like', $term)
                ->orWhereHas('user', fn ($u) => $u->where('email', 'like', $term)->orWhere('name', 'like', $term)));
        }
        $query->orderByDesc('created_at')->orderByDesc('id');

        return AdminOrderResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminOrderResource
    {
        return (new AdminOrderResource($this->find($publicId)))->detailed();
    }

    public function cancel(OrderActionRequest $request, string $publicId): AdminOrderResource
    {
        $order = $this->orders->cancel($request->user(), $this->find($publicId), $request->validated('reason'), $request);

        return (new AdminOrderResource($order))->detailed();
    }

    public function refund(OrderActionRequest $request, string $publicId): JsonResponse
    {
        $result = $this->orders->refund(
            $request->user(), $this->find($publicId), $request->validated('amount'),
            (bool) $request->validated('allow_consumed', false), $request->validated('reason'), $request,
        );

        return response()->json([
            'data' => (new AdminOrderResource($result['order']))->detailed()->resolve(),
            'meta' => ['outcome' => $result['outcome'], 'entitlements_revoked' => $result['entitlements_revoked']],
        ]);
    }

    private function find(string $publicId): Order
    {
        return Order::query()->with(['user', 'items', 'payments'])->where('public_id', $publicId)->firstOrFail();
    }
}
