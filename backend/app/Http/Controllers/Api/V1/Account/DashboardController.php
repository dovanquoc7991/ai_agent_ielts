<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ListAccountRequest;
use App\Http\Requests\Api\V1\ListOrdersRequest;
use App\Http\Resources\Api\V1\EntitlementResource;
use App\Http\Resources\Api\V1\OrderResource;
use App\Http\Resources\Api\V1\PaymentResource;
use App\Models\Order;
use App\Models\Payment;
use App\Models\UserEntitlement;
use App\Services\Entitlements\PlanService;
use App\Services\Vocabulary\VocabularyProgressService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Gate;

/** Every query is scoped to the authenticated user's id (no IDOR). */
class DashboardController extends Controller
{
    public function overview(Request $request, PlanService $plans, VocabularyProgressService $vocabulary): JsonResponse
    {
        $uid = $request->user()->id;
        $usable = fn () => UserEntitlement::query()->where('user_id', $uid)->excludingTrials()->usable();

        $primary = $usable()->with(['package', 'orderItem'])
            ->orderByRaw('expires_at IS NULL')->orderBy('expires_at')->orderBy('id')->first();

        $limited = $usable()->where('is_unlimited_tests', false);
        $remaining = (int) $limited->clone()->selectRaw('COALESCE(SUM(tests_total - tests_used), 0) as r')->value('r');
        $nearest = $usable()->whereNotNull('expires_at')->min('expires_at');

        $recent = Payment::query()->where('user_id', $uid)->with('order:id,public_id')
            ->latest('created_at')->latest('id')->limit(5)->get();

        return response()->json(['data' => [
            'active_packages_count' => $usable()->count(),
            'active_package' => $primary ? (new EntitlementResource($primary))->resolve() : null,
            'tests_remaining' => [
                'limited' => $remaining,
                'has_unlimited' => $usable()->where('is_unlimited_tests', true)->exists(),
            ],
            'nearest_expiry' => $nearest ? Carbon::parse($nearest)->toIso8601String() : null,
            'total_orders' => Order::query()->where('user_id', $uid)->count(),
            'recent_transactions' => PaymentResource::collection($recent)->resolve(),
            'plan' => $plans->quota($request->user()), // same block as GET /me/plan (ADR-018)
            'vocabulary' => $vocabulary->dashboard($request->user()), // VT-2: feeds the dashboard vocabulary block
        ]]);
    }

    public function packages(ListAccountRequest $request): AnonymousResourceCollection
    {
        $q = UserEntitlement::query()->where('user_id', $request->user()->id)->excludingTrials()->with(['package', 'orderItem']);

        match ($request->input('status')) {
            'active' => $q->held()->orderByRaw('expires_at IS NULL')->orderBy('expires_at')->orderBy('id'),
            'expired' => $q->lapsed()->orderByDesc('id'),
            default => $q->orderByDesc('id'),
        };

        return EntitlementResource::collection($q->paginate($request->perPage())->withQueryString());
    }

    public function orders(ListOrdersRequest $request): AnonymousResourceCollection
    {
        $orders = Order::query()->where('user_id', $request->user()->id)
            ->when($request->input('status'), fn ($q, $s) => $q->where('status', $s))
            ->with(['items', 'payments'])->latest('created_at')->latest('id')
            ->paginate($request->perPage())->withQueryString();

        return OrderResource::collection($orders);
    }

    public function order(Request $request, string $publicId): OrderResource
    {
        // Ownership is part of the lookup: another user's order is a plain 404.
        $order = Order::query()->where('user_id', $request->user()->id)
            ->where('public_id', $publicId)->with(['items', 'payments'])->firstOrFail();
        Gate::authorize('view', $order);

        return (new OrderResource($order))->detailed();
    }

    public function payments(ListAccountRequest $request): AnonymousResourceCollection
    {
        $payments = Payment::query()->where('user_id', $request->user()->id)
            ->with('order:id,public_id')->latest('created_at')->latest('id')
            ->paginate($request->perPage())->withQueryString();

        return PaymentResource::collection($payments);
    }
}
