<?php

namespace App\Http\Controllers\Api\V1\Commerce;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Commerce\AddCartItemRequest;
use App\Http\Requests\Api\V1\Commerce\ApplyCouponRequest;
use App\Http\Requests\Api\V1\Commerce\MergeCartRequest;
use App\Http\Requests\Api\V1\Commerce\UpdateCartItemRequest;
use App\Services\Cart\CartService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Owner-scoped: every operation resolves the cart from the authenticated user, never from a client id. */
class CartController extends Controller
{
    public function __construct(private readonly CartService $carts) {}

    public function show(Request $request): JsonResponse
    {
        return $this->cart($request);
    }

    public function addItem(AddCartItemRequest $request): JsonResponse
    {
        $package = $this->carts->resolvePackage($request->integer('package_id') ?: null, $request->input('slug'));
        $r = $this->carts->add($request->user(), $package, $request->quantity());

        return $this->cart($request, ['meta' => ['result' => $r['result']], 'adjusted' => $r['adjusted']]);
    }

    public function updateItem(UpdateCartItemRequest $request, int $item): JsonResponse
    {
        $adjusted = $this->carts->setQuantity($request->user(), $item, (int) $request->validated('quantity'));

        return $this->cart($request, ['adjusted' => $adjusted]);
    }

    public function removeItem(Request $request, int $item): JsonResponse
    {
        $this->carts->remove($request->user(), $item);

        return $this->cart($request);
    }

    public function clear(Request $request): JsonResponse
    {
        $this->carts->clear($request->user());

        return $this->cart($request);
    }

    public function applyCoupon(ApplyCouponRequest $request): JsonResponse
    {
        $this->carts->applyCoupon($request->user(), $request->validated('code'));

        return $this->cart($request);
    }

    public function removeCoupon(Request $request): JsonResponse
    {
        $this->carts->removeCoupon($request->user());

        return $this->cart($request);
    }

    public function merge(MergeCartRequest $request): JsonResponse
    {
        $r = $this->carts->merge($request->user(), $request->entries());

        return $this->cart($request, ['adjusted' => $r['adjusted'], 'dropped' => $r['dropped']]);
    }

    /** @param array<string, mixed> $extra */
    private function cart(Request $request, array $extra = []): JsonResponse
    {
        return response()->json(['data' => $this->carts->view($request->user())] + $extra)
            ->header('Cache-Control', 'no-store, private');
    }
}
