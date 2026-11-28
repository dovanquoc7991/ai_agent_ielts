<?php

namespace Tests\Feature\Commerce;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\AuditLog;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\PaymentEvent;
use App\Models\UserEntitlement;
use App\Services\Payments\PaymentProviderRegistry;
use App\Services\Payments\WebhookSignature;

class WebhookAndProviderTest extends CommerceTestCase
{
    // ---- registry / payment methods ----

    public function test_payment_methods_lists_only_enabled_providers(): void
    {
        $this->getJson('/api/v1/payment-methods')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 'manual')->assertJsonPath('data.0.is_test', false)->assertJsonPath('data.0.label', 'Bank transfer');

        $this->enableTestProvider();
        $res = $this->getJson('/api/v1/payment-methods')->assertOk()->assertJsonCount(2, 'data');
        $this->assertSame(['manual', 'test'], array_column($res->json('data'), 'id'));
        $this->assertSame([false, true], array_column($res->json('data'), 'is_test'));

        config(['payments.providers.manual.enabled' => false]);
        $this->getJson('/api/v1/payment-methods')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', 'test');
    }

    public function test_test_provider_is_hard_blocked_in_production_even_when_enabled(): void
    {
        $this->enableTestProvider();
        $u = $this->customer();
        $order = $this->placeOrder($u, [$this->pkg()], 'test');
        $payment = $order->payments()->firstOrFail();
        $this->assertTrue($payment->is_test);
        $this->assertSame('TEST-'.$payment->public_id, $payment->provider_reference);

        $this->app['env'] = 'production';
        $this->flushHeaders()->withHeader('Accept', 'application/json'); // no stateful origin: CSRF applies outside "testing"

        // Not listed.
        $this->getJson('/api/v1/payment-methods')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', 'manual');
        $this->assertNull(app(PaymentProviderRegistry::class)->enabledOrNull('test'));
        // Not usable at checkout.
        $this->addToCart($u, $this->pkg())->assertOk();
        $this->checkoutApi($u, ['payment_method' => 'test'])->assertStatus(422)->assertJsonStructure(['errors' => ['payment_method']]);
        // Webhook endpoint disabled (404) even with a valid signature.
        $body = $this->providerEvent($payment);
        $this->webhook('test', $body)->assertStatus(404);
        // Customer simulation endpoint and admin confirm are refused too.
        $this->actingAs($u)->postJson("/api/v1/payments/{$payment->public_id}/test-complete")->assertStatus(404);
        $this->actingAs($this->admin())->postJson("/api/v1/admin/payments/{$payment->public_id}/confirm")->assertStatus(409)->assertJsonPath('reason', 'not_confirmable');

        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(PaymentStatus::PENDING, $payment->fresh()->status);
    }

    public function test_test_provider_disabled_by_default(): void
    {
        $this->assertNull(app(PaymentProviderRegistry::class)->enabledOrNull('test'));
        $u = $this->customer();
        $this->addToCart($u, $this->pkg());
        $this->checkoutApi($u, ['payment_method' => 'test'])->assertStatus(422);
    }

    public function test_test_payments_are_labelled_is_test_everywhere(): void
    {
        $u = $this->customer();
        $this->enableTestProvider();
        $this->addToCart($u, $this->pkg());
        $res = $this->checkoutApi($u, ['payment_method' => 'test'])->assertCreated()->assertJsonPath('data.payment.is_test', true)
            ->assertJsonPath('data.payment.provider', 'test');
        $this->assertStringContainsString('Test mode', $res->json('data.payment.instructions.text'));
        $this->getJson('/api/v1/account/payments')->assertJsonPath('data.0.is_test', true);
        $this->getJson('/api/v1/account/orders')->assertJsonPath('data.0.payment.is_test', true);
    }

    public function test_test_complete_runs_through_the_confirmation_service_and_is_idempotent(): void
    {
        $u = $this->customer();
        $order = $this->providerOrder($u);
        $payment = $order->payments()->firstOrFail();

        $this->actingAs($u)->postJson("/api/v1/payments/{$payment->public_id}/test-complete", ['outcome' => 'success'])->assertOk()
            ->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.payment.is_test', true)->assertJsonPath('data.payment.status', 'PAID');
        $this->postJson("/api/v1/payments/{$payment->public_id}/test-complete")->assertOk();
        $this->assertSame(1, UserEntitlement::count());

        // Another user's payment is a 404; a manual payment is not completable through the test provider.
        $this->actingAs($this->customer())->postJson("/api/v1/payments/{$payment->public_id}/test-complete")->assertStatus(404);
        $manual = $this->placeOrder($u, [$this->pkg()]);
        $this->actingAs($u)->postJson('/api/v1/payments/'.$manual->payments()->firstOrFail()->public_id.'/test-complete')->assertStatus(404);
        $this->postJson("/api/v1/payments/{$payment->public_id}/test-complete", ['outcome' => 'bogus'])->assertStatus(422);
    }

    public function test_test_complete_failure_outcome_marks_the_payment_failed(): void
    {
        $u = $this->customer();
        $order = $this->providerOrder($u);
        $this->actingAs($u)->postJson('/api/v1/payments/'.$order->payments()->firstOrFail()->public_id.'/test-complete', ['outcome' => 'failure'])
            ->assertOk()->assertJsonPath('data.status', 'PENDING')->assertJsonPath('data.payment_status', 'FAILED')->assertJsonPath('data.payment.status', 'FAILED');
        $this->assertSame(0, UserEntitlement::count());
    }

    // ---- webhook ----

    public function test_webhook_is_disabled_without_a_configured_secret_or_for_unknown_providers(): void
    {
        $order = $this->providerOrder($this->customer());
        $payment = $order->payments()->firstOrFail();

        $this->enableTestProvider(false); // enabled but NO secret
        $this->webhook('test', $this->providerEvent($payment), self::WEBHOOK_SECRET)->assertStatus(404);
        $this->webhook('manual', $this->providerEvent($payment))->assertStatus(404); // manual has no webhook
        $this->webhook('stripe', $this->providerEvent($payment))->assertStatus(404);
        $this->assertSame(0, UserEntitlement::count());
    }

    public function test_webhook_rejects_bad_signatures_stale_timestamps_and_unsigned_requests(): void
    {
        $order = $this->providerOrder($this->customer());
        $payment = $order->payments()->firstOrFail();
        $body = $this->providerEvent($payment, 'payment.succeeded', 'evt_sig');

        $this->webhook('test', $body, 'wrong-secret-entirely')->assertStatus(401);
        $this->webhook('test', $body, self::WEBHOOK_SECRET, null, 'deadbeef')->assertStatus(401);
        $this->webhook('test', $body, self::WEBHOOK_SECRET, time() - 3600)->assertStatus(401);   // replayed old capture
        $this->webhook('test', $body, self::WEBHOOK_SECRET, time() + 3600)->assertStatus(401);
        // Tampered body with a signature computed over the original.
        $raw = json_encode($body);
        $sig = WebhookSignature::sign(self::WEBHOOK_SECRET, (string) time(), $raw);
        $tampered = $body;
        $tampered['amount'] = 1;
        $this->webhook('test', $tampered, self::WEBHOOK_SECRET, null, $sig)->assertStatus(401);
        // No headers at all.
        $this->call('POST', '/api/v1/webhooks/payments/test', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], $raw)->assertStatus(401);

        $this->assertSame(0, PaymentEvent::count(), 'rejected calls never touch the event ledger');
        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(PaymentStatus::PENDING, $payment->fresh()->status);
    }

    public function test_valid_webhook_confirms_once_and_replays_are_duplicates(): void
    {
        $u = $this->customer();
        $order = $this->providerOrder($u, $this->pkg(['max_quantity_per_order' => 2]));
        $payment = $order->payments()->firstOrFail();
        $body = $this->providerEvent($payment, 'payment.succeeded', 'evt_dup');

        $first = $this->webhook('test', $body)->assertOk()->assertJsonPath('data.status', 'processed')
            ->assertJsonPath('data.payment_status', 'PAID')->assertJsonPath('data.order_status', 'CONFIRMED');
        $this->assertSame($payment->public_id, $first->json('data.payment_id'));

        foreach (range(1, 9) as $_) {
            $this->webhook('test', $body)->assertOk()->assertJsonPath('data.status', 'duplicate');
        }
        // A re-sent event with a NEW id for an already paid payment is also a harmless no-op.
        $this->webhook('test', $this->providerEvent($payment, 'payment.succeeded', 'evt_other'))->assertOk()->assertJsonPath('data.status', 'ignored');

        $this->assertSame(1, UserEntitlement::count());
        $this->assertSame(2, PaymentEvent::count());
        $paid = $payment->fresh();
        $this->assertSame(PaymentStatus::PAID, $paid->status);
        $this->assertNotNull($paid->paid_at);
        $this->assertNull($paid->confirmed_by, 'webhook confirmations are not admin confirmations');
        $audit = AuditLog::where('action', 'payment.confirmed')->firstOrFail();
        $this->assertSame('webhook', $audit->after['source']);
        $this->assertNull($audit->actor_id);
        $this->assertSame(OrderStatus::CONFIRMED, $order->fresh()->status);
    }

    public function test_webhook_by_provider_reference_and_payload_validation(): void
    {
        $order = $this->providerOrder($this->customer());
        $payment = $order->payments()->firstOrFail();

        $this->webhook('test', ['event_id' => 'e1', 'type' => 'payment.bogus', 'payment_id' => $payment->public_id])->assertStatus(422)->assertJsonStructure(['errors' => ['event']]);
        $this->webhook('test', ['type' => 'payment.succeeded', 'payment_id' => $payment->public_id])->assertStatus(422);
        $this->webhook('test', ['event_id' => 'e2', 'type' => 'payment.succeeded'])->assertStatus(422);
        $this->webhook('test', ['event_id' => 'e3', 'type' => 'payment.succeeded', 'payment_id' => str_repeat('Z', 26)])->assertStatus(404);
        $this->webhook('test', ['event_id' => 'e4', 'type' => 'payment.succeeded', 'amount' => 'ten', 'payment_id' => $payment->public_id])->assertStatus(422);

        $this->webhook('test', ['event_id' => 'e5', 'type' => 'payment.succeeded', 'provider_reference' => $payment->provider_reference])
            ->assertOk()->assertJsonPath('data.status', 'processed');
        $this->assertSame(1, UserEntitlement::count());
    }

    public function test_webhook_amount_mismatch_is_rejected_and_not_recorded(): void
    {
        $order = $this->providerOrder($this->customer());
        $payment = $order->payments()->firstOrFail();

        $this->webhook('test', $this->providerEvent($payment, 'payment.succeeded', 'evt_amt', ['amount' => $payment->amount - 1]))
            ->assertStatus(422)->assertJsonPath('reason', 'amount_mismatch');
        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(0, PaymentEvent::count());
        // The genuine event with the same id still succeeds afterwards.
        $this->webhook('test', $this->providerEvent($payment, 'payment.succeeded', 'evt_amt'))->assertOk();
        $this->assertSame(1, UserEntitlement::count());
    }

    public function test_webhook_failed_cancelled_and_refunded_events(): void
    {
        $u = $this->customer();
        $this->enableTestProvider();

        // failed, then late success
        $o1 = $this->placeOrder($u, [$this->pkg()], 'test');
        $p1 = $o1->payments()->firstOrFail();
        $this->webhook('test', $this->providerEvent($p1, 'payment.failed', 'f1', ['reason' => 'card declined']))->assertOk()->assertJsonPath('data.payment_status', 'FAILED');
        $this->assertSame('card declined', $p1->fresh()->failure_reason);
        $this->assertSame(0, UserEntitlement::count());
        $this->webhook('test', $this->providerEvent($p1, 'payment.succeeded', 's1'))->assertOk()->assertJsonPath('data.payment_status', 'PAID');
        $this->assertSame(1, UserEntitlement::count());

        // refunded (full, unconsumed) revokes
        $this->webhook('test', $this->providerEvent($p1, 'payment.refunded', 'r1'))->assertOk()->assertJsonPath('data.status', 'processed')
            ->assertJsonPath('data.payment_status', 'REFUNDED')->assertJsonPath('data.order_status', 'REFUNDED');
        $this->assertSame('REVOKED', UserEntitlement::firstOrFail()->status->value);

        // cancelled cancels the order
        $o2 = $this->placeOrder($u, [$this->pkg()], 'test');
        $p2 = $o2->payments()->firstOrFail();
        $this->webhook('test', $this->providerEvent($p2, 'payment.cancelled', 'c1'))->assertOk()->assertJsonPath('data.order_status', 'CANCELLED');
        // paying a cancelled payment is a conflict
        $this->webhook('test', $this->providerEvent($p2, 'payment.succeeded', 's2'))->assertStatus(409)->assertJsonPath('reason', 'invalid_transition');
        $this->assertSame(1, UserEntitlement::count());
        $this->assertSame(0, PaymentEvent::where('event_id', 's2')->count());
    }

    public function test_webhook_partial_refund_needs_review_and_changes_nothing(): void
    {
        $order = $this->providerOrder($this->customer());
        $payment = $order->payments()->firstOrFail();
        $this->webhook('test', $this->providerEvent($payment, 'payment.succeeded', 's'))->assertOk();

        $this->webhook('test', $this->providerEvent($payment, 'payment.refunded', 'r', ['refund_amount' => 100]))
            ->assertOk()->assertJsonPath('data.status', 'needs_review')->assertJsonPath('data.payment_status', 'PAID');
        $this->assertSame('ACTIVE', UserEntitlement::firstOrFail()->status->value);
        $this->assertSame('needs_review', PaymentEvent::where('event_id', 'r')->firstOrFail()->result);
    }

    public function test_webhook_works_without_a_session_or_user_and_sets_no_cookies(): void
    {
        $order = $this->providerOrder($this->customer());
        $res = $this->webhook('test', $this->providerEvent($order->payments()->firstOrFail()));
        $res->assertOk();
        $this->assertEmpty($res->headers->getCookies(), 'no session/XSRF cookies on a server-to-server call');
    }

    // ---- admin confirmation ----

    public function test_admin_confirmation_authorization_matrix(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $url = '/api/v1/admin/payments/'.$order->payments()->firstOrFail()->public_id.'/confirm';

        $this->assertEnvelope($this->postJson($url), 401, 'unauthenticated');
        $customer = $this->customer();
        $this->assertEnvelope($this->actingAs($customer)->postJson($url), 403, 'forbidden');
        $this->assertDatabaseHas('audit_logs', ['action' => 'authz.denied', 'actor_id' => $customer->id]);
        // The owner of the order is not an admin either.
        $this->assertEnvelope($this->actingAs($order->user)->postJson($url), 403, 'forbidden');
        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(PaymentStatus::PENDING, $order->payments()->firstOrFail()->status);
    }

    public function test_admin_confirms_manual_payment_once_with_audit_and_idempotently(): void
    {
        $user = $this->customer();
        $order = $this->placeOrder($user, [$this->pkg()]);
        $payment = $order->payments()->firstOrFail();
        $admin = $this->admin();
        $url = "/api/v1/admin/payments/{$payment->public_id}/confirm";

        $this->actingAs($admin)->postJson($url, ['provider_reference' => 'BANK-77', 'note' => 'Matched on statement'])->assertOk()
            ->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.payment_status', 'PAID')
            ->assertJsonPath('meta.already_confirmed', false)->assertJsonPath('meta.entitlements_granted', 1);
        foreach (range(1, 9) as $_) {
            $this->postJson($url)->assertOk()->assertJsonPath('meta.already_confirmed', true)->assertJsonPath('meta.entitlements_granted', 0);
        }

        $this->assertSame(1, UserEntitlement::count());
        $payment->refresh();
        $this->assertSame($admin->id, $payment->confirmed_by);
        $this->assertSame('BANK-77', $payment->provider_reference);
        $log = AuditLog::where('action', 'payment.confirmed')->sole();
        $this->assertSame($admin->id, $log->actor_id);
        $this->assertSame('ADMIN', $log->actor_role);
        $this->assertSame('admin', $log->after['source']);
        $this->assertSame($order->public_id, $log->after['order_id']);

        // The customer now sees the activated package.
        $this->actingAs($user)->getJson('/api/v1/account/packages?status=active')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/account/overview')->assertJsonPath('data.active_packages_count', 1);
    }

    public function test_admin_confirm_validation_and_unknown_payment(): void
    {
        $this->actingAs($this->admin());
        $this->assertEnvelope($this->postJson('/api/v1/admin/payments/'.str_repeat('A', 26).'/confirm'), 404, 'not_found');
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $url = '/api/v1/admin/payments/'.$order->payments()->firstOrFail()->public_id.'/confirm';
        $this->postJson($url, ['note' => str_repeat('x', 501)])->assertStatus(422);
        $this->postJson($url, ['provider_reference' => str_repeat('x', 129)])->assertStatus(422);
        $this->assertSame(0, UserEntitlement::count());
    }

    public function test_api_never_exposes_provider_payloads_or_secrets(): void
    {
        $u = $this->customer();
        $order = $this->providerOrder($u);
        $payment = $order->payments()->firstOrFail();
        $this->webhook('test', $this->providerEvent($payment))->assertOk();

        $json = $this->actingAs($u)->getJson("/api/v1/account/orders/{$order->public_id}")->getContent()
            .$this->getJson('/api/v1/account/payments')->getContent();
        $this->assertStringNotContainsString(self::WEBHOOK_SECRET, $json);
        $this->assertStringNotContainsString('raw_payload', $json);
        $this->assertStringNotContainsString('idempotency', $json);
        $this->assertStringNotContainsString('last_event', $json);
    }

    public function test_payment_factory_rows_still_work_with_the_service(): void
    {
        // Rows created by factories (no checkout) can be confirmed too: guards the service against hidden assumptions.
        $order = Order::factory()->create();
        OrderItem::factory()->create(['order_id' => $order->id, 'quantity' => 2, 'entitlement_plan' => null, 'unlimited_tests' => false, 'tests_total' => 7]);
        $payment = Payment::factory()->create(['order_id' => $order->id]);

        $this->pay($order->refresh());
        $this->assertSame(2, UserEntitlement::count());
        $this->assertSame(7, UserEntitlement::first()->tests_total);
    }
}
