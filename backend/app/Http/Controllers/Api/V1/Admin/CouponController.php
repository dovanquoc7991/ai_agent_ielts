<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\CouponRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminCouponResource;
use App\Models\CouponCode;
use App\Models\Order;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;

class CouponController extends Controller
{
    private const AUDIT_FIELDS = [
        'code', 'description', 'discount_type', 'discount_value', 'max_discount_amount', 'min_order_amount',
        'starts_at', 'ends_at', 'usage_limit_total', 'usage_limit_per_user', 'is_active', 'applies_to_package_ids',
    ];

    private function snap(CouponCode $c): array
    {
        $out = [];
        foreach ($c->only(self::AUDIT_FIELDS) as $k => $v) {
            $out[$k] = $v instanceof \BackedEnum ? $v->value : ($v instanceof \DateTimeInterface ? $v->format('c') : $v);
        }

        return $out;
    }

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = CouponCode::query();
        if (isset($v['discount_type'])) {
            $query->where('discount_type', $v['discount_type']);
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('code', 'like', $term)->orWhere('description', 'like', $term));
        }
        if (isset($v['state'])) {
            $now = now();
            match ($v['state']) {
                'disabled' => $query->where('is_active', false),
                'scheduled' => $query->where('is_active', true)->where('starts_at', '>', $now),
                'expired' => $query->where('is_active', true)->where('ends_at', '<=', $now),
                'exhausted' => $query->where('is_active', true)->whereNotNull('usage_limit_total')->whereColumn('times_redeemed', '>=', 'usage_limit_total'),
                'active' => $query->where('is_active', true)
                    ->where(fn ($q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
                    ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', $now))
                    ->where(fn ($q) => $q->whereNull('usage_limit_total')->orWhereColumn('times_redeemed', '<', 'usage_limit_total')),
            };
        }
        $query->orderByDesc('id');

        return AdminCouponResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(int $id): AdminCouponResource
    {
        return new AdminCouponResource(CouponCode::query()->findOrFail($id));
    }

    public function store(CouponRequest $request): JsonResponse
    {
        $coupon = DB::transaction(function () use ($request) {
            $coupon = CouponCode::create($request->validated() + ['is_active' => true]);
            AuditLogger::recordFor('coupon.created', $coupon, $request->user(), $this->snap($coupon), request: $request);

            return $coupon;
        });

        return (new AdminCouponResource($coupon->refresh()))->response()->setStatusCode(201);
    }

    public function update(CouponRequest $request, int $id): AdminCouponResource
    {
        $coupon = CouponCode::query()->findOrFail($id);
        $data = $request->validated();
        // Decided on the admin's input, before any server-side adjustment below.
        $toggleOnly = array_keys($data) === ['is_active'];
        // A cap only applies to percent coupons: switching to FIXED must not keep the old stored cap.
        if (($data['discount_type'] ?? $coupon->discount_type?->value) === 'FIXED' && $coupon->max_discount_amount !== null) {
            $data['max_discount_amount'] = null;
        }
        if (isset($data['code']) && $data['code'] !== $coupon->code && $coupon->redemptions()->exists()) {
            throw ApiProblemException::conflict('coupon_redeemed', 'The code of a redeemed coupon cannot change. Disable it and create a new one.');
        }

        DB::transaction(function () use ($coupon, $data, $request, $toggleOnly) {
            $before = $this->snap($coupon);
            $coupon->fill($data)->save();
            $coupon->refresh();
            AuditLogger::recordFor(
                $toggleOnly ? ($coupon->is_active ? 'coupon.enabled' : 'coupon.disabled') : 'coupon.updated',
                $coupon, $request->user(), $this->snap($coupon), $before, $request,
            );
        });

        return new AdminCouponResource($coupon);
    }

    /** Redeemed (or order-referenced) coupons are never deleted: disable them instead (409 coupon_in_use). */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $coupon = CouponCode::query()->findOrFail($id);
        if ($coupon->redemptions()->exists() || $coupon->times_redeemed > 0 || Order::query()->where('coupon_code_id', $coupon->id)->exists()) {
            throw ApiProblemException::conflict('coupon_in_use', 'This coupon has been used. Disable it instead of deleting it.');
        }

        DB::transaction(function () use ($coupon, $request) {
            $before = $this->snap($coupon);
            $coupon->delete();
            AuditLogger::recordFor('coupon.deleted', $coupon, $request->user(), [], $before, $request);
        });

        return response()->json(null, 204);
    }
}
