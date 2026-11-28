<?php

namespace App\Services\Orders;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Exceptions\ApiProblemException;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\User;
use App\Services\Cart\CartService;
use App\Services\Entitlements\EntitlementPlan;
use App\Services\Payments\PaymentProvider;
use App\Services\Payments\PaymentProviderRegistry;
use App\Services\Pricing\CouponRejectedException;
use App\Services\Pricing\PricingService;
use App\Support\AuditLogger;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Turns the SERVER cart into an order. The client sends no prices: items and coupon come from the cart, money is
 * recomputed from live packages inside the transaction and frozen into order_items (price + entitlement plan
 * snapshot). Order and payment both start PENDING; no entitlement exists until a payment is confirmed.
 */
class CheckoutService
{
    /** Reasons that carry the refreshed cart in `data` so the client can re-render without another request. */
    private const CART_REASONS = ['price_changed', 'item_unavailable', 'quantity_exceeded', 'coupon_invalid', 'empty_cart'];

    public function __construct(
        private readonly CartService $carts,
        private readonly PricingService $pricing,
        private readonly PaymentProviderRegistry $providers,
    ) {}

    /**
     * @param  int|null  $expectedTotal  total (minor units) the customer saw; mismatch => 409 price_changed
     *
     * @throws ApiProblemException 409 with a machine-readable reason
     * @throws ValidationException 422 for payment_method problems
     */
    public function checkout(User $user, ?string $paymentMethod, ?string $idempotencyKey, ?int $expectedTotal, ?string $expectedCurrency, ?Request $request = null): CheckoutResult
    {
        $fingerprint = hash('sha256', 'method='.($paymentMethod ?? ''));

        if ($idempotencyKey !== null && ($existing = $this->existingFor($user, $idempotencyKey, $fingerprint))) {
            return new CheckoutResult($existing, true);
        }

        try {
            $this->preflight($user);

            $order = DB::transaction(fn () => $this->createOrder(
                $user, $paymentMethod, $idempotencyKey, $fingerprint, $expectedTotal, $expectedCurrency, $request,
            ));

            return new CheckoutResult($order, false);
        } catch (UniqueConstraintViolationException $e) {
            // Parallel request with the same Idempotency-Key lost the race: return the winner's order.
            if ($idempotencyKey !== null && ($existing = $this->existingFor($user, $idempotencyKey, $fingerprint))) {
                return new CheckoutResult($existing, true);
            }
            throw $e;
        } catch (ApiProblemException $e) {
            // A same-key request that ran while the first one committed finds the cart already emptied by it
            // (in preflight or under the cart lock): replay the order that request created instead of a 409.
            if ($e->apiReason() === 'empty_cart' && $idempotencyKey !== null
                && ($existing = $this->existingFor($user, $idempotencyKey, $fingerprint))) {
                return new CheckoutResult($existing, true);
            }
            if (in_array($e->apiReason(), self::CART_REASONS, true)) {
                $e->withExtra(['data' => $this->carts->view($user)]);
            }
            throw $e;
        }
    }

    private function existingFor(User $user, string $key, string $fingerprint): ?Order
    {
        $order = Order::query()->where('user_id', $user->id)->where('idempotency_key', $key)->first();
        if (! $order) {
            return null;
        }
        if (! hash_equals((string) $order->idempotency_fingerprint, $fingerprint)) {
            throw ApiProblemException::conflict('idempotency_key_reuse', 'This Idempotency-Key was already used with different parameters.');
        }

        return $order->load(['items', 'payments']);
    }

    /** Cheap checks on the priced cart view (also detaches a coupon that stopped being valid). */
    private function preflight(User $user): void
    {
        $view = $this->carts->view($user);
        if ($view['items'] === []) {
            throw ApiProblemException::conflict('empty_cart', 'Your cart is empty.');
        }
        if ($view['coupon_removed_reason'] !== null) {
            throw ApiProblemException::conflict('coupon_invalid', 'Your coupon no longer applies and was removed.');
        }
        if ($view['has_unavailable_items']) {
            throw ApiProblemException::conflict('item_unavailable', 'A package in your cart is no longer available.');
        }
        foreach ($view['items'] as $line) {
            if ($line['quantity_exceeded']) {
                throw ApiProblemException::conflict('quantity_exceeded', 'A quantity in your cart is above the maximum allowed.');
            }
        }
    }

    private function createOrder(User $user, ?string $paymentMethod, ?string $key, string $fingerprint, ?int $expectedTotal, ?string $expectedCurrency, ?Request $request): Order
    {
        // Serialise checkouts of the same user: the second one finds an empty cart.
        $cart = Cart::query()->where('user_id', $user->id)->lockForUpdate()->first();
        $items = $cart ? CartItem::query()->where('cart_id', $cart->id)->with('package.features')->orderBy('id')->get() : collect();
        if ($items->isEmpty()) {
            throw ApiProblemException::conflict('empty_cart', 'Your cart is empty.');
        }

        $pairs = [];
        foreach ($items as $item) {
            $p = $item->package;
            if (! CartService::purchasable($p)) {
                throw ApiProblemException::conflict('item_unavailable', "{$p->name} is no longer available.");
            }
            if ($item->quantity > CartService::maxQuantity($p)) {
                throw ApiProblemException::conflict('quantity_exceeded', "The most you can order of {$p->name} is ".CartService::maxQuantity($p).'.');
            }
            $pairs[] = [$p, $item->quantity];
        }

        try {
            $priced = $this->pricing->quote($pairs, $user, $cart->coupon);
        } catch (CouponRejectedException) {
            throw ApiProblemException::conflict('coupon_invalid', 'Your coupon no longer applies.');
        }

        if (($expectedTotal !== null && $expectedTotal !== $priced->total)
            || ($expectedCurrency !== null && strtoupper($expectedCurrency) !== $priced->currency)) {
            throw ApiProblemException::conflict('price_changed', 'Prices changed since you added these items.');
        }

        $provider = $this->provider($paymentMethod, $priced->requiresPayment());

        $order = Order::create([
            'public_id' => (string) Str::ulid(),
            'user_id' => $user->id,
            'status' => OrderStatus::PENDING,
            'payment_status' => PaymentStatus::PENDING,
            'currency' => $priced->currency,
            'subtotal_amount' => $priced->subtotal,
            'discount_amount' => $priced->discount,
            'total_amount' => $priced->total,
            'coupon_code_id' => $priced->coupon?->id,
            'coupon_code_snapshot' => $priced->coupon?->code,
            'billing_name' => $user->name,
            'billing_email' => $user->email,
            'ip_address' => $request?->ip(),
            'idempotency_key' => $key,
            'idempotency_fingerprint' => $key !== null ? $fingerprint : null,
        ]);

        foreach ($priced->lines as $line) {
            $p = $line->package;
            OrderItem::create([
                'order_id' => $order->id,
                'package_id' => $p->id,
                'quantity' => $line->quantity,
                'package_name' => $p->name,
                'package_type' => $p->type,
                'unit_price_amount' => $line->unitAmount,
                'original_unit_price_amount' => $line->originalUnitAmount,
                'line_total_amount' => $line->lineTotalAmount,
                'tests_total' => $p->tests_total,
                'unlimited_tests' => $p->unlimited_tests,
                'validity_value' => $p->validity_value,
                'validity_unit' => $p->validity_unit,
                'features_snapshot' => $p->features->map(fn ($f) => [
                    'label' => $f->label, 'feature_key' => $f->feature_key, 'is_highlight' => $f->is_highlight,
                ])->values()->all(),
                'entitlement_plan' => EntitlementPlan::fromPackage($p),
            ]);
        }

        $payment = Payment::create([
            'public_id' => (string) Str::ulid(),
            'order_id' => $order->id,
            'user_id' => $user->id,
            'provider' => $provider->key(),
            'method' => $provider->method(),
            'status' => PaymentStatus::PENDING,
            'amount' => $order->total_amount,
            'currency' => $order->currency,
            'idempotency_key' => $key,
            'is_test' => $provider->isTest(),
        ]);
        if ($overrides = $provider->initiate($order, $payment)) {
            $payment->forceFill($overrides)->save();
        }

        // Cart is consumed by the order.
        CartItem::query()->where('cart_id', $cart->id)->delete();
        $cart->forceFill(['coupon_code_id' => null])->save();

        AuditLogger::recordFor('order.created', $order, $user, [
            'number' => $order->number, 'total' => $order->total_amount, 'currency' => $order->currency,
            'provider' => $provider->key(), 'coupon' => $order->coupon_code_snapshot, 'is_test' => $provider->isTest(),
        ], request: $request);

        return $order->load(['items', 'payments']);
    }

    private function provider(?string $method, bool $requiresPayment): PaymentProvider
    {
        if ($method === null || $method === '') {
            if ($requiresPayment) {
                throw ValidationException::withMessages(['payment_method' => ['Select a payment method.']]);
            }
            // Nothing to pay (100% coupon): the order still waits for a confirmation, via the default provider.
            $enabled = $this->providers->enabled();
            $default = (string) config('payments.default', 'manual');

            return $enabled[$default] ?? (reset($enabled) ?: throw ValidationException::withMessages(['payment_method' => ['No payment method is available.']]));
        }

        return $this->providers->enabledOrNull($method)
            ?? throw ValidationException::withMessages(['payment_method' => ['This payment method is not available.']]);
    }
}
