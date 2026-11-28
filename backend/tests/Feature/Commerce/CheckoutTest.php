<?php

namespace Tests\Feature\Commerce;

use App\Enums\OrderStatus;
use App\Enums\PackageStatus;
use App\Enums\PaymentStatus;
use App\Models\CartItem;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Models\WebsiteSetting;
use Illuminate\Support\Facades\Cache;

class CheckoutTest extends CommerceTestCase
{
    public function test_checkout_requires_authentication(): void
    {
        $this->assertEnvelope($this->postJson('/api/v1/checkout', ['payment_method' => 'manual', 'accept_terms' => true]), 401, 'unauthenticated');
    }

    public function test_checkout_creates_pending_order_items_snapshot_and_payment_without_entitlements(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['name' => 'Twenty Tests', 'price_amount' => 5900, 'original_price_amount' => 7900, 'tests_total' => 20, 'max_quantity_per_order' => 5]);
        $this->addToCart($u, $p, 2);

        $res = $this->checkoutApi($u)->assertCreated();
        $res->assertJsonPath('data.status', 'PENDING')->assertJsonPath('data.payment_status', 'PENDING')
            ->assertJsonPath('data.subtotal.amount', 11800)->assertJsonPath('data.total.amount', 11800)
            ->assertJsonPath('data.items.0.package_name', 'Twenty Tests')->assertJsonPath('data.items.0.quantity', 2)
            ->assertJsonPath('data.items.0.unit_price.amount', 5900)->assertJsonPath('data.items.0.original_unit_price.amount', 7900)
            ->assertJsonPath('data.items.0.tests_total', 20)
            ->assertJsonPath('data.payment.provider', 'manual')->assertJsonPath('data.payment.method', 'bank_transfer')
            ->assertJsonPath('data.payment.status', 'PENDING')->assertJsonPath('data.payment.is_test', false)
            ->assertJsonPath('data.payment.amount.amount', 11800)->assertJsonPath('data.fulfilled_at', null);
        $this->assertMatchesRegularExpression('/^ORD-[A-Z2-9]{8}$/', $res->json('data.number'));
        $this->assertSame($res->json('data.number'), $res->json('data.payment.reference'));
        $this->assertMatchesRegularExpression('/^[0-9A-Z]{26}$/', $res->json('data.id'));

        $this->assertSame(0, UserEntitlement::count(), 'no entitlement before a confirmed payment');
        $this->assertSame(0, CartItem::count(), 'cart is consumed');
        $item = OrderItem::firstOrFail();
        $this->assertSame('TEST_CREDITS', $item->entitlement_plan['kind']);
        $this->assertSame(20, $item->entitlement_plan['tests_total']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'order.created', 'actor_id' => $u->id]);
    }

    public function test_price_tampering_is_ignored_and_expected_total_guards_stale_prices(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 5900]);
        $this->addToCart($u, $p);

        // Client-side values (total, items, prices, coupon discount) have no effect.
        $res = $this->checkoutApi($u, [
            'total' => 1, 'amount' => 1, 'subtotal' => 1, 'discount' => 5000, 'unit_price' => 1,
            'items' => [['package_id' => $p->id, 'price' => 1, 'quantity' => 50]],
        ])->assertCreated();
        $res->assertJsonPath('data.total.amount', 5900)->assertJsonPath('data.items.0.quantity', 1)->assertJsonPath('data.items.0.unit_price.amount', 5900);
        $this->assertSame(5900, Order::firstOrFail()->total_amount);
        $this->assertSame(5900, Payment::firstOrFail()->amount);

        // Stale price guard: the admin changed the price after the customer looked at the cart.
        $this->addToCart($u, $p);
        $p->update(['price_amount' => 7000]);
        $res = $this->checkoutApi($u, ['expected_total' => ['amount' => 5900, 'currency' => 'USD']])->assertStatus(409);
        $res->assertJsonPath('reason', 'price_changed')->assertJsonPath('code', 'conflict')
            ->assertJsonPath('data.total.amount', 7000)->assertJsonStructure(['message', 'code', 'reason', 'data', 'request_id']);
        $this->assertSame(1, Order::count(), 'no order created on price change');

        // Re-confirming with the new total works.
        $this->checkoutApi($u, ['expected_total' => ['amount' => 7000, 'currency' => 'USD']])->assertCreated()->assertJsonPath('data.total.amount', 7000);
    }

    public function test_idempotency_key_replay_returns_the_same_order(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $key = 'idem-key-0001';

        $first = $this->checkoutApi($u, [], $key)->assertCreated();
        $second = $this->checkoutApi($u, [], $key)->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame($first->json('data.id'), $second->json('data.id'));
        $this->assertSame($first->json('data.number'), $second->json('data.number'));
        $this->assertSame(1, Order::count());
        $this->assertSame(1, Payment::count());

        // Replay still works after the cart was refilled (the key maps to the first order).
        $this->addToCart($u, $this->pkg());
        $this->checkoutApi($u, [], $key)->assertOk()->assertJsonPath('data.id', $first->json('data.id'));
        $this->assertSame(1, Order::count());
        $this->assertSame(1, CartItem::count(), 'replay must not consume the new cart');

        // Same key, different parameters: refused.
        $this->enableTestProvider();
        $this->checkoutApi($u, ['payment_method' => 'test'], $key)->assertStatus(409)->assertJsonPath('reason', 'idempotency_key_reuse');

        // Keys are per user: another user's identical key creates their own order.
        $other = $this->customer();
        $this->addToCart($other, $this->pkg());
        $this->checkoutApi($other, [], $key)->assertCreated();
        $this->assertSame(2, Order::count());
    }

    public function test_idempotency_key_format_is_validated_and_an_existing_keyed_order_is_replayed(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $this->checkoutApi($u, [], 'bad key!')->assertStatus(422)->assertJsonStructure(['errors' => ['idempotency_key']]);

        // An order with this key already exists (what a concurrent winner leaves behind); the DB unique
        // (user_id, idempotency_key) is the cross-process backstop, here the replay path returns that order.
        $winner = Order::factory()->create(['user_id' => $u->id, 'idempotency_key' => 'race-key-0001', 'idempotency_fingerprint' => hash('sha256', 'method=manual')]);
        Payment::factory()->create(['order_id' => $winner->id]);
        $this->checkoutApi($u, [], 'race-key-0001')->assertOk()->assertJsonPath('data.id', $winner->public_id);
        $this->assertSame(1, Order::count());
    }

    public function test_without_a_key_double_submit_cannot_create_two_orders(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $this->checkoutApi($u)->assertCreated();
        $this->checkoutApi($u)->assertStatus(409)->assertJsonPath('reason', 'empty_cart');
        $this->assertSame(1, Order::count());
    }

    public function test_unverified_user_is_blocked_unless_the_setting_is_off(): void
    {
        $u = User::factory()->unverified()->create();
        $this->addToCart($u, $this->pkg());

        $this->assertEnvelope($this->checkoutApi($u), 403, 'forbidden');
        $this->assertSame(0, Order::count());

        $this->setSetting('email_verification_required_for_checkout', false);
        Cache::forget(WebsiteSetting::PUBLIC_CACHE_KEY);
        $this->checkoutApi($u)->assertCreated();
    }

    public function test_validation_and_payment_method_rules(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());

        $this->checkoutApi($u, ['accept_terms' => false])->assertStatus(422)->assertJsonStructure(['errors' => ['accept_terms']]);
        $this->checkoutApi($u, ['payment_method' => null])->assertStatus(422)->assertJsonStructure(['errors' => ['payment_method']]);
        $this->checkoutApi($u, ['payment_method' => 'stripe'])->assertStatus(422)->assertJsonStructure(['errors' => ['payment_method']]);
        $this->checkoutApi($u, ['payment_method' => 'test'])->assertStatus(422)->assertJsonStructure(['errors' => ['payment_method']]); // disabled
        $this->assertSame(0, Order::count());
        $this->assertSame(1, CartItem::count());
    }

    public function test_unavailable_item_and_exceeded_quantity_block_checkout_with_reasons(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['max_quantity_per_order' => 5]);
        $this->addToCart($u, $p, 4);

        $p->update(['max_quantity_per_order' => 2]);
        $this->checkoutApi($u)->assertStatus(409)->assertJsonPath('reason', 'quantity_exceeded')->assertJsonPath('data.items.0.quantity_exceeded', true);

        $p->update(['status' => PackageStatus::INACTIVE]);
        $this->checkoutApi($u)->assertStatus(409)->assertJsonPath('reason', 'item_unavailable')->assertJsonPath('data.has_unavailable_items', true);
        $this->assertSame(0, Order::count());
    }

    public function test_coupon_invalidated_before_checkout_returns_409_and_is_removed(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg(['price_amount' => 10000]));
        $c = CouponCode::factory()->create(['code' => 'GO']);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'GO'])->assertOk();
        $c->update(['ends_at' => now()->subMinute()]);

        $this->checkoutApi($u)->assertStatus(409)->assertJsonPath('reason', 'coupon_invalid')->assertJsonPath('data.coupon', null);
        $this->assertSame(0, Order::count());
        $this->checkoutApi($u)->assertCreated()->assertJsonPath('data.total.amount', 10000);
    }

    public function test_coupon_is_recorded_only_when_the_order_is_paid(): void
    {
        $u = $this->customer();
        $coupon = CouponCode::factory()->create(['code' => 'SAVE10', 'discount_value' => 10]);
        $this->addToCart($u, $this->pkg(['price_amount' => 10000]));
        $this->postJson('/api/v1/cart/coupon', ['code' => 'SAVE10']);

        $id = $this->checkoutApi($u)->assertCreated()->json('data.id');
        $order = Order::where('public_id', $id)->firstOrFail();
        $this->assertSame($coupon->id, $order->coupon_code_id);
        $this->assertSame(0, CouponRedemption::count());
        $this->assertSame(0, $coupon->fresh()->times_redeemed);

        $this->pay($order);
        $this->assertSame(1, CouponRedemption::count());
        $this->assertSame(1000, CouponRedemption::firstOrFail()->discount_amount);
        $this->assertSame(1, $coupon->fresh()->times_redeemed);
    }

    public function test_free_order_still_waits_for_confirmation(): void
    {
        $u = $this->customer();
        CouponCode::factory()->create(['code' => 'FREE', 'discount_value' => 100]);
        $this->addToCart($u, $this->pkg(['price_amount' => 3000]));
        $this->postJson('/api/v1/cart/coupon', ['code' => 'FREE'])->assertOk()->assertJsonPath('data.requires_payment', false)->assertJsonPath('data.total.amount', 0);

        // payment_method is optional when nothing is payable; the order is NOT auto-activated.
        $res = $this->actingAs($u)->postJson('/api/v1/checkout', ['accept_terms' => true])->assertCreated();
        $res->assertJsonPath('data.total.amount', 0)->assertJsonPath('data.status', 'PENDING')->assertJsonPath('data.payment_status', 'PENDING')
            ->assertJsonPath('data.payment.amount.amount', 0)->assertJsonPath('data.payment.instructions', null);
        $this->assertSame(0, UserEntitlement::count());

        $this->pay(Order::firstOrFail());
        $this->assertSame(1, UserEntitlement::count());
    }

    public function test_snapshot_is_unchanged_after_the_package_is_edited(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['name' => 'Original', 'price_amount' => 5000, 'tests_total' => 10]);
        $order = $this->placeOrder($u, [$p]);

        $p->update(['name' => 'Renamed', 'price_amount' => 99999, 'tests_total' => 500, 'status' => PackageStatus::INACTIVE]);
        $p->delete(); // archived

        $this->actingAs($u)->getJson("/api/v1/account/orders/{$order->public_id}")->assertOk()
            ->assertJsonPath('data.items.0.package_name', 'Original')->assertJsonPath('data.items.0.unit_price.amount', 5000)
            ->assertJsonPath('data.items.0.tests_total', 10)->assertJsonPath('data.total.amount', 5000);

        // Activation reads the snapshot, never the live (edited/archived) package.
        $this->pay($order);
        $e = UserEntitlement::firstOrFail();
        $this->assertSame(10, $e->tests_total);
        $this->assertSame('Original', $e->orderItem->package_name);
    }

    public function test_manual_instructions_are_private_and_only_in_the_authenticated_order_payload(): void
    {
        $this->setSetting('payment_manual_instructions', "Bank: Example Bank\nAccount: 123", false);
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $res = $this->checkoutApi($u)->assertCreated();
        $res->assertJsonPath('data.payment.instructions.text', "Bank: Example Bank\nAccount: 123")->assertJsonPath('data.payment.instructions.fields', []);

        $this->getJson("/api/v1/account/orders/{$res->json('data.id')}")->assertOk()->assertJsonPath('data.payment.instructions.text', "Bank: Example Bank\nAccount: 123");
        // Not in the list payload and never public.
        $this->getJson('/api/v1/account/orders')->assertOk()->assertJsonMissingPath('data.0.payment.instructions');
        $this->assertStringNotContainsString('Example Bank', $this->getJson('/api/v1/settings/public')->getContent());
        $this->assertStringNotContainsString('Example Bank', $this->getJson('/api/v1/payment-methods')->getContent());
        // Other users cannot read it.
        $this->actingAs($this->customer())->getJson("/api/v1/account/orders/{$res->json('data.id')}")->assertStatus(404);
    }

    public function test_manual_instructions_are_null_when_not_configured(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $this->checkoutApi($u)->assertCreated()->assertJsonPath('data.payment.instructions', null);
    }

    public function test_order_detail_has_payments_and_timeline_and_is_owner_scoped(): void
    {
        $alice = $this->customer();
        $order = $this->placeOrder($alice, [$this->pkg()]);
        $this->pay($order);

        $res = $this->actingAs($alice)->getJson("/api/v1/account/orders/{$order->public_id}")->assertOk();
        $res->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.payment_status', 'PAID')
            ->assertJsonCount(1, 'data.payments')->assertJsonPath('data.payments.0.status', 'PAID');
        $events = array_column($res->json('data.timeline'), 'event');
        $this->assertContains('order.created', $events);
        $this->assertContains('payment.paid', $events);
        $this->assertContains('order.fulfilled', $events);

        $this->assertEnvelope($this->actingAs($this->customer())->getJson("/api/v1/account/orders/{$order->public_id}"), 404, 'not_found');
    }

    public function test_orders_list_status_filter_and_payment_summary(): void
    {
        $u = $this->customer();
        $paid = $this->placeOrder($u, [$this->pkg()]);
        $this->pay($paid);
        $pending = $this->placeOrder($u, [$this->pkg()]);

        $this->actingAs($u)->getJson('/api/v1/account/orders?status=PENDING')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $pending->public_id)->assertJsonPath('data.0.payment.provider', 'manual');
        $this->getJson('/api/v1/account/orders?status=CONFIRMED')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $paid->public_id);
        $this->getJson('/api/v1/account/orders?status=BOGUS')->assertStatus(422);
        $this->getJson('/api/v1/account/orders')->assertJsonCount(2, 'data');
    }

    // ---- cancel ----

    public function test_customer_can_cancel_own_pending_order_idempotently(): void
    {
        $u = $this->customer();
        $order = $this->placeOrder($u, [$this->pkg()]);

        $this->actingAs($u)->postJson("/api/v1/account/orders/{$order->public_id}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'CANCELLED')->assertJsonPath('data.payment_status', 'CANCELLED')
            ->assertJsonPath('data.payment.status', 'CANCELLED');
        $this->assertNotNull($order->fresh()->cancelled_at);
        // Idempotent.
        $this->postJson("/api/v1/account/orders/{$order->public_id}/cancel")->assertOk()->assertJsonPath('data.status', 'CANCELLED');
        $this->assertSame(0, UserEntitlement::count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.cancelled', 'actor_id' => $u->id]);
    }

    public function test_cancel_rules_idor_and_paid_orders(): void
    {
        $alice = $this->customer();
        $bob = $this->customer();
        $order = $this->placeOrder($alice, [$this->pkg()]);

        $this->assertEnvelope($this->actingAs($bob)->postJson("/api/v1/account/orders/{$order->public_id}/cancel"), 404, 'not_found');
        $this->assertSame(OrderStatus::PENDING, $order->fresh()->status);
        $this->assertEnvelope($this->postJson('/api/v1/account/orders/'.str_repeat('A', 26).'/cancel'), 404, 'not_found');

        $this->pay($order);
        $this->actingAs($alice)->postJson("/api/v1/account/orders/{$order->public_id}/cancel")->assertStatus(409)->assertJsonPath('code', 'conflict');
        $this->assertSame(OrderStatus::CONFIRMED, $order->fresh()->status);
        $this->assertSame(1, UserEntitlement::count());
    }

    public function test_cancel_requires_authentication(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->assertEnvelope($this->postJson("/api/v1/account/orders/{$order->public_id}/cancel"), 401, 'unauthenticated');
    }

    public function test_payment_after_cancellation_is_refused_and_grants_nothing(): void
    {
        $u = $this->customer();
        $order = $this->placeOrder($u, [$this->pkg()]);
        $this->actingAs($u)->postJson("/api/v1/account/orders/{$order->public_id}/cancel")->assertOk();

        $admin = $this->admin();
        $this->actingAs($admin)->postJson('/api/v1/admin/payments/'.$order->payments()->firstOrFail()->public_id.'/confirm')->assertStatus(409);
        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(PaymentStatus::CANCELLED, $order->payments()->firstOrFail()->status);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.transition_rejected']);
    }

    public function test_checkout_is_throttled(): void
    {
        $u = $this->customer();
        for ($i = 0; $i < 10; $i++) {
            $this->checkoutApi($u)->assertStatus(409); // empty cart each time, still counts
        }
        $this->checkoutApi($u)->assertStatus(429)->assertJsonPath('code', 'rate_limited');
    }
}
