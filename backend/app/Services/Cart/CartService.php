<?php

namespace App\Services\Cart;

use App\Enums\DiscountType;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Exceptions\ReasonedValidationException;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\CouponCode;
use App\Models\Package;
use App\Models\User;
use App\Services\Pricing\CouponRejectedException;
use App\Services\Pricing\CouponService;
use App\Services\Pricing\PricingResult;
use App\Services\Pricing\PricingService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Server-side cart. It stores ONLY (package, quantity) and an optional coupon; every price and total is computed
 * from live packages on each read, so a client can never influence money.
 */
class CartService
{
    public const MAX_LINES = 20;

    public function __construct(
        private readonly PricingService $pricing,
        private readonly CouponService $coupons,
    ) {}

    // ---------------------------------------------------------------- rules

    /** Effective per-order maximum (server-authoritative): only quantity-type packages (and packages whose max says so) exceed 1. */
    public static function maxQuantity(Package $p): int
    {
        return match ($p->type) {
            PackageType::MONTHLY, PackageType::YEARLY => 1,
            PackageType::TEST_QUANTITY, PackageType::HYBRID => max(1, (int) $p->max_quantity_per_order),
        };
    }

    /** ACTIVE, not archived, priced (free packages are not sold in Phase 1) and grants something. */
    public static function purchasable(Package $p): bool
    {
        return ! $p->trashed()
            && $p->status === PackageStatus::ACTIVE
            && $p->price_amount > 0
            && ($p->unlimited_tests || ($p->tests_total ?? 0) > 0 || ($p->validity_value !== null && $p->validity_unit !== null));
    }

    // ---------------------------------------------------------------- cart access

    public function cartFor(User $user): Cart
    {
        try {
            return Cart::query()->firstOrCreate(['user_id' => $user->id]);
        } catch (UniqueConstraintViolationException) {
            return Cart::query()->where('user_id', $user->id)->firstOrFail(); // lost a creation race
        }
    }

    /** Resolve a purchasable package by id or slug (public rules), or fail with reason item_unavailable. */
    public function resolvePackage(int|string|null $id, ?string $slug): Package
    {
        $q = Package::query()->public();
        $id !== null ? $q->whereKey($id) : $q->where('slug', (string) $slug);
        $package = $q->first();
        if (! $package || ! self::purchasable($package)) {
            throw ReasonedValidationException::reason('item_unavailable', ['package_id' => ['This package is not available.']]);
        }

        return $package;
    }

    // ---------------------------------------------------------------- mutations

    /**
     * Add a package. Quantity packages increment up to their maximum (excess is clamped and reported);
     * packages capped at 1 are a no-op when already present.
     *
     * @return array{result: string, adjusted: list<array<string, mixed>>}
     */
    public function add(User $user, Package $package, int $quantity): array
    {
        $max = self::maxQuantity($package);

        return DB::transaction(function () use ($user, $package, $quantity, $max) {
            $cart = $this->cartFor($user);
            $item = CartItem::query()->where('cart_id', $cart->id)->where('package_id', $package->id)->first();

            if (! $item) {
                if (CartItem::query()->where('cart_id', $cart->id)->count() >= self::MAX_LINES) {
                    throw ReasonedValidationException::reason('cart_full', ['package_id' => ['Your cart is full.']]);
                }
                $applied = min($max, max(1, $quantity));
                try {
                    CartItem::create(['cart_id' => $cart->id, 'package_id' => $package->id, 'quantity' => $applied]);
                } catch (UniqueConstraintViolationException) {
                    return $this->add($user, $package, $quantity); // parallel add of the same package: now it exists
                }

                return ['result' => 'added', 'adjusted' => $this->adjustment($package, $quantity, $applied, $max)];
            }

            if ($max === 1) {
                return ['result' => 'unchanged', 'adjusted' => []];
            }
            $requested = $item->quantity + max(1, $quantity);
            $applied = min($max, $requested);
            $item->update(['quantity' => $applied]);
            $cart->touch();

            return ['result' => 'updated', 'adjusted' => $this->adjustment($package, $requested, $applied, $max)];
        });
    }

    /** @return list<array<string, mixed>> */
    public function setQuantity(User $user, int $itemId, int $quantity): array
    {
        $cart = $this->cartFor($user);
        // Ownership is part of the lookup: another user's cart item is a plain 404.
        $item = CartItem::query()->where('cart_id', $cart->id)->whereKey($itemId)->with('package')->firstOrFail();
        $package = $item->package;
        if (! self::purchasable($package)) {
            throw ReasonedValidationException::reason('item_unavailable', ['quantity' => ['This package is no longer available.']]);
        }
        $max = self::maxQuantity($package);
        $applied = min($max, max(1, $quantity));
        $item->update(['quantity' => $applied]);
        $cart->touch();

        return $this->adjustment($package, $quantity, $applied, $max);
    }

    public function remove(User $user, int $itemId): void
    {
        $cart = $this->cartFor($user);
        CartItem::query()->where('cart_id', $cart->id)->whereKey($itemId)->firstOrFail()->delete();
        $cart->touch();
    }

    public function clear(User $user): void
    {
        $cart = $this->cartFor($user);
        DB::transaction(function () use ($cart) {
            CartItem::query()->where('cart_id', $cart->id)->delete();
            $cart->forceFill(['coupon_code_id' => null])->save();
        });
    }

    /**
     * Guest-cart merge. Per package: result = min(max, max(server, local)), so a retried merge is idempotent.
     * Anything that is not purchasable is dropped (not an error): the merge never fails the login flow.
     *
     * @param  list<array{package_id?: int|null, slug?: string|null, quantity?: int|null}>  $entries
     * @return array{adjusted: list<array<string, mixed>>, dropped: list<array<string, mixed>>}
     */
    public function merge(User $user, array $entries): array
    {
        $adjusted = [];
        $dropped = [];

        // Combine duplicate entries first (max wins), keeping the caller's identifier for reporting.
        $wanted = [];
        foreach ($entries as $e) {
            $id = isset($e['package_id']) ? (int) $e['package_id'] : null;
            $slug = isset($e['slug']) ? (string) $e['slug'] : null;
            $qty = max(1, (int) ($e['quantity'] ?? 1));
            $q = Package::query()->withTrashed();
            $id !== null ? $q->whereKey($id) : $q->where('slug', (string) $slug);
            $package = $q->first();
            $ident = ['package_id' => $id ?? $package?->id, 'slug' => $slug ?? $package?->slug];

            if (! $package || ! self::purchasable($package)) {
                $dropped[] = $ident + ['reason' => 'unavailable'];

                continue;
            }
            $wanted[$package->id] = ['package' => $package, 'quantity' => max($wanted[$package->id]['quantity'] ?? 0, $qty)];
        }

        DB::transaction(function () use ($user, $wanted, &$adjusted, &$dropped) {
            $cart = $this->cartFor($user);
            foreach ($wanted as $packageId => ['package' => $package, 'quantity' => $local]) {
                $max = self::maxQuantity($package);
                $item = CartItem::query()->where('cart_id', $cart->id)->where('package_id', $packageId)->first();
                $target = min($max, max($item?->quantity ?? 0, $local));

                if (! $item) {
                    if (CartItem::query()->where('cart_id', $cart->id)->count() >= self::MAX_LINES) {
                        $dropped[] = ['package_id' => $packageId, 'slug' => $package->slug, 'reason' => 'cart_full'];

                        continue;
                    }
                    CartItem::create(['cart_id' => $cart->id, 'package_id' => $packageId, 'quantity' => $target]);
                } elseif ($item->quantity !== $target) {
                    $item->update(['quantity' => $target]);
                }
                array_push($adjusted, ...$this->adjustment($package, $local, $target, $max));
            }
            $cart->touch();
        });

        return ['adjusted' => $adjusted, 'dropped' => $dropped];
    }

    // ---------------------------------------------------------------- coupon

    /** @throws ReasonedValidationException coupon_invalid | coupon_already_used */
    public function applyCoupon(User $user, string $code): void
    {
        $cart = $this->cartFor($user);
        $coupon = $this->coupons->find($code);
        $lines = $this->lines($cart, true);
        if ($lines === []) {
            throw ReasonedValidationException::reason('empty_cart', ['code' => ['Your cart is empty.']]);
        }

        try {
            if (! $coupon) {
                throw new CouponRejectedException(CouponRejectedException::NOT_FOUND);
            }
            $this->pricing->quote($lines, $user, $coupon); // validates everything, including limits
        } catch (CouponRejectedException $e) {
            throw ReasonedValidationException::reason($e->reason, ['code' => [$e->getMessage()]]);
        }

        $cart->forceFill(['coupon_code_id' => $coupon->id])->save();
    }

    public function removeCoupon(User $user): void
    {
        $this->cartFor($user)->forceFill(['coupon_code_id' => null])->save();
    }

    // ---------------------------------------------------------------- read model

    /**
     * Purchasable [package, quantity] pairs of a cart (or all lines when $onlyAvailable is false).
     *
     * @return list<array{0: Package, 1: int}>
     */
    public function lines(Cart $cart, bool $onlyAvailable): array
    {
        $out = [];
        foreach (CartItem::query()->where('cart_id', $cart->id)->with('package')->orderBy('id')->get() as $item) {
            if ($onlyAvailable && ! self::purchasable($item->package)) {
                continue;
            }
            $out[] = [$item->package, $item->quantity];
        }

        return $out;
    }

    /**
     * Fully priced cart view. A coupon that stopped being valid is detached here and reported ONCE through
     * `coupon_removed_reason` ("invalid" | "already_used").
     *
     * @return array<string, mixed>
     */
    public function view(User $user): array
    {
        $cart = $this->cartFor($user)->load(['items' => fn ($q) => $q->orderBy('id'), 'items.package', 'coupon']);

        $available = [];
        foreach ($cart->items as $item) {
            if (self::purchasable($item->package)) {
                $available[] = [$item->package, $item->quantity];
            }
        }

        $coupon = $cart->coupon;
        $removedReason = null;
        try {
            $result = $this->pricing->quote($available, $user, $coupon);
        } catch (CouponRejectedException $e) {
            $cart->forceFill(['coupon_code_id' => null])->save();
            $removedReason = $e->reason === 'coupon_already_used' ? 'already_used' : 'invalid';
            $coupon = null;
            $result = $this->pricing->quote($available, $user, null);
        }

        return $this->payload($cart, $result, $coupon, $removedReason);
    }

    /** @return array<string, mixed> */
    private function payload(Cart $cart, PricingResult $result, ?CouponCode $coupon, ?string $removedReason): array
    {
        $money = fn (int $a) => ['amount' => $a, 'currency' => $result->currency];
        $priced = [];
        foreach ($result->lines as $l) {
            $priced[$l->package->id] = $l;
        }

        $items = [];
        $hasUnavailable = false;
        $count = 0;
        foreach ($cart->items as $item) {
            $p = $item->package;
            $available = isset($priced[$p->id]);
            $hasUnavailable = $hasUnavailable || ! $available;
            $max = self::maxQuantity($p);
            $count += $item->quantity;
            $items[] = [
                'id' => $item->id,
                'quantity' => $item->quantity,
                'max_quantity' => $max,
                'quantity_exceeded' => $item->quantity > $max,
                'available' => $available,
                'package' => [
                    'id' => $p->id,
                    'slug' => $p->slug,
                    'name' => $p->name,
                    'type' => $p->type->value,
                    'tests_total' => $p->tests_total,
                    'unlimited_tests' => $p->unlimited_tests,
                    'validity' => $p->validity_value !== null && $p->validity_unit !== null
                        ? ['value' => $p->validity_value, 'unit' => $p->validity_unit->value] : null,
                ],
                'unit_price' => $money($p->price_amount),
                'original_unit_price' => $p->original_price_amount !== null ? $money($p->original_price_amount) : null,
                'line_total' => $money($p->price_amount * $item->quantity),
            ];
        }

        return [
            'items' => $items,
            'item_count' => $count,
            'currency' => $result->currency,
            'subtotal' => $money($result->subtotal),
            'discount' => $money($result->discount),
            'total' => $money($result->total),
            'coupon' => $coupon ? [
                'code' => $coupon->code,
                'label' => $coupon->discount_type === DiscountType::PERCENT ? $coupon->discount_value.'% off' : 'Coupon discount',
                'discount_type' => $coupon->discount_type->value,
                'discount_value' => $coupon->discount_value,
            ] : null,
            'coupon_removed_reason' => $removedReason,
            // 0 after a 100% coupon: no online payment is needed, but the order still waits for confirmation.
            'requires_payment' => $result->requiresPayment(),
            'has_unavailable_items' => $hasUnavailable,
        ];
    }

    /** @return list<array<string, mixed>> */
    private function adjustment(Package $package, int $requested, int $applied, int $max): array
    {
        return $requested > $applied
            ? [['package_id' => $package->id, 'name' => $package->name, 'requested' => $requested, 'applied' => $applied, 'max' => $max]]
            : [];
    }
}
