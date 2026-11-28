<?php

namespace Tests\Feature\Admin;

use App\Enums\EntitlementStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\AuditLog;
use App\Models\Order;
use App\Models\Payment;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementService;

class AdminOrderPaymentTest extends AdminTestCase
{
    private const O = '/api/v1/admin/orders';

    private const P = '/api/v1/admin/payments';

    public function test_order_list_filters_search_and_pagination(): void
    {
        $ann = $this->customer(['email' => 'ann@example.test', 'name' => 'Ann']);
        $bob = $this->customer(['email' => 'bob@example.test', 'name' => 'Bob']);
        $paid = $this->placeOrder($ann, [$this->pkg()]);
        $this->pay($paid);
        $pending = $this->placeOrder($bob, [$this->pkg()]);
        $old = $this->placeOrder($bob, [$this->pkg()]);
        Order::whereKey($old->id)->update(['created_at' => now()->subDays(40)]);
        $this->asAdmin();

        $this->getJson(self::O)->assertOk()->assertJsonPath('meta.total', 3)->assertJsonPath('data.0.user.email', fn ($e) => $e !== null);
        $this->getJson(self::O.'?status=CONFIRMED')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $paid->public_id);
        $this->getJson(self::O.'?payment_status=PENDING')->assertJsonCount(2, 'data');
        $this->getJson(self::O.'?q='.$pending->number)->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $pending->public_id);
        $this->getJson(self::O.'?q=ann@')->assertJsonCount(1, 'data');
        $this->getJson(self::O.'?from='.now()->subDays(7)->toDateString())->assertJsonCount(2, 'data');
        $this->getJson(self::O.'?to='.now()->subDays(30)->toDateString())->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $old->public_id);
        $this->getJson(self::O.'?from=2026-12-31&to=2026-01-01')->assertStatus(422);
        $this->getJson(self::O.'?per_page=2')->assertJsonCount(2, 'data')->assertJsonPath('meta.last_page', 2);
        $this->getJson(self::O.'?status=WHATEVER')->assertStatus(422);
    }

    public function test_order_detail_has_user_payments_entitlements_and_refund_info(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 4200])]);
        $this->pay($order);

        $this->asAdmin()->getJson(self::O.'/'.$order->public_id)->assertOk()
            ->assertJsonPath('data.number', $order->number)
            ->assertJsonPath('data.user.id', $order->user_id)
            ->assertJsonCount(1, 'data.payments')->assertJsonCount(1, 'data.entitlements')
            ->assertJsonPath('data.refund.refundable', true)->assertJsonPath('data.refund.tests_consumed', false)
            ->assertJsonPath('data.refund.amount.amount', 4200)
            ->assertJsonStructure(['data' => ['timeline']]);
        $this->getJson(self::O.'/'.str_repeat('Z', 26))->assertNotFound();
    }

    public function test_cancel_pending_order_is_audited_and_idempotent(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->asAdmin()->postJson(self::O.'/'.$order->public_id.'/cancel', ['reason' => 'Customer asked by email'])
            ->assertOk()->assertJsonPath('data.status', 'CANCELLED')->assertJsonPath('data.cancel_reason', 'admin_cancelled');

        $this->assertSame(PaymentStatus::CANCELLED, $this->paymentStatus($order));
        $this->assertSame(0, $this->entitlementCount());
        $log = $this->audit('order.cancelled', $order->id);
        $this->assertSame('PENDING', $log->before['status']);
        $this->assertSame('CANCELLED', $log->after['status']);
        $this->assertSame('Customer asked by email', $log->after['reason']);

        $this->postJson(self::O.'/'.$order->public_id.'/cancel')->assertOk(); // replay
    }

    public function test_cancel_after_failed_payment_and_refuse_paid_orders(): void
    {
        $failed = $this->placeOrder($this->customer(), [$this->pkg()]);
        $pid = $failed->payments()->firstOrFail()->public_id;
        $this->asAdmin()->postJson(self::P."/$pid/fail", ['reason' => 'Transfer never arrived'])->assertOk();
        $this->postJson(self::O.'/'.$failed->public_id.'/cancel')->assertOk()->assertJsonPath('data.status', 'CANCELLED');

        $paid = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->pay($paid);
        $this->postJson(self::O.'/'.$paid->public_id.'/cancel')->assertStatus(409)->assertJsonPath('reason', 'order_not_cancellable');
        $this->assertSame(OrderStatus::CONFIRMED, $paid->fresh()->status);
    }

    public function test_full_refund_revokes_entitlements_and_is_idempotent(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 5000])]);
        $this->pay($order);

        $this->asAdmin()->postJson(self::O.'/'.$order->public_id.'/refund', ['reason' => 'Duplicate purchase'])
            ->assertOk()->assertJsonPath('data.status', 'REFUNDED')->assertJsonPath('data.payment_status', 'REFUNDED')
            ->assertJsonPath('meta.outcome', 'processed')->assertJsonPath('meta.entitlements_revoked', 1);

        $this->assertSame(EntitlementStatus::REVOKED, UserEntitlement::firstOrFail()->status);
        $log = $this->audit('order.refunded', $order->id);
        $this->assertSame('CONFIRMED', $log->before['status']);
        $this->assertSame('REFUNDED', $log->after['status']);
        $this->assertSame('Duplicate purchase', $log->after['reason']);
        $this->audit('payment.refunded');

        $this->postJson(self::O.'/'.$order->public_id.'/refund')->assertOk()->assertJsonPath('meta.outcome', 'ignored');
        $this->assertSame(1, AuditLog::where('action', 'order.refunded')->count());
        // Explicit full amount is also fine on a fresh order.
        $second = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 2000])]);
        $this->pay($second);
        $this->postJson(self::O.'/'.$second->public_id.'/refund', ['amount' => 2000])->assertOk()->assertJsonPath('data.status', 'REFUNDED');
    }

    public function test_refund_after_consumption_needs_an_explicit_decision(): void
    {
        $customer = $this->customer();
        $order = $this->placeOrder($customer, [$this->pkg()]);
        $this->pay($order);
        app(EntitlementService::class)->consume($customer);

        $this->asAdmin()->getJson(self::O.'/'.$order->public_id)->assertJsonPath('data.refund.tests_consumed', true);
        $this->postJson(self::O.'/'.$order->public_id.'/refund')
            ->assertStatus(409)->assertJsonPath('reason', 'refund_requires_decision')->assertJsonPath('data.tests_consumed', true);
        $this->assertSame(OrderStatus::CONFIRMED, $order->fresh()->status);
        $this->assertSame(EntitlementStatus::ACTIVE, UserEntitlement::firstOrFail()->status);
        $this->audit('payment.refund_needs_review');

        $this->postJson(self::O.'/'.$order->public_id.'/refund', ['allow_consumed' => true, 'reason' => 'Goodwill'])
            ->assertOk()->assertJsonPath('data.status', 'REFUNDED');
        $this->assertSame(EntitlementStatus::REVOKED, UserEntitlement::firstOrFail()->status);
        $this->assertTrue($this->audit('order.refunded', $order->id)->after['allow_consumed']);
    }

    public function test_partial_refund_is_refused_with_a_clear_error_and_changes_nothing(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 5000])]);
        $this->pay($order);

        $this->asAdmin()->postJson(self::O.'/'.$order->public_id.'/refund', ['amount' => 1000, 'allow_consumed' => true])
            ->assertStatus(409)->assertJsonPath('reason', 'partial_refund_unsupported')->assertJsonPath('data.paid_amount', 5000);
        $this->assertSame(OrderStatus::CONFIRMED, $order->fresh()->status);
        $this->assertSame(PaymentStatus::PAID, $this->paymentStatus($order));
        $this->assertTrue($this->audit('payment.refund_needs_review')->after['partial']);

        $this->postJson(self::O.'/'.$order->public_id.'/refund', ['amount' => 5001])->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->postJson(self::O.'/'.$order->public_id.'/refund', ['amount' => 0])->assertStatus(422);
        $this->postJson(self::O.'/'.$order->public_id.'/refund', ['allow_consumed' => 'maybe'])->assertStatus(422);
    }

    public function test_pending_order_is_not_refundable(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->asAdmin()->postJson(self::O.'/'.$order->public_id.'/refund')->assertStatus(409)->assertJsonPath('reason', 'order_not_refundable');
    }

    public function test_payment_list_filters_and_detail(): void
    {
        $a = $this->placeOrder($this->customer(['email' => 'pay@example.test']), [$this->pkg()]);
        $b = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->pay($a, $this->admin);
        $this->asAdmin()->postJson(self::P.'/'.$b->payments()->first()->public_id.'/fail', ['reason' => 'No funds'])->assertOk();

        $this->getJson(self::P)->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson(self::P.'?status=FAILED')->assertJsonCount(1, 'data')->assertJsonPath('data.0.failure_reason', 'No funds');
        $this->getJson(self::P.'?status=PAID')->assertJsonCount(1, 'data');
        $this->getJson(self::P.'?provider=manual&is_test=0')->assertJsonCount(2, 'data');
        $this->getJson(self::P.'?provider=test')->assertJsonCount(0, 'data');
        $this->getJson(self::P.'?q=pay@example')->assertJsonCount(1, 'data');
        $this->getJson(self::P.'?q='.$b->number)->assertJsonCount(1, 'data');
        $this->getJson(self::P.'?per_page=1')->assertJsonCount(1, 'data')->assertJsonPath('meta.last_page', 2);
        $this->getJson(self::P.'?status=NOPE')->assertStatus(422);

        $pid = $a->payments()->first()->public_id;
        $this->getJson(self::P."/$pid")->assertOk()->assertJsonPath('data.order_number', $a->number)
            ->assertJsonPath('data.confirmed_by.id', $this->admin->id)->assertJsonStructure(['data' => ['events']])
            ->assertJsonMissingPath('data.raw_payload');
    }

    public function test_confirm_manual_payment_replay_keeps_a_single_entitlement_set(): void
    {
        $order = $this->placeOrder($this->customer(), [[$this->pkg(['max_quantity_per_order' => 3]), 3]]);
        $pid = $order->payments()->firstOrFail()->public_id;
        $this->asAdmin();

        $this->postJson(self::P."/$pid/confirm", ['provider_reference' => 'BANK-1'])->assertOk()
            ->assertJsonPath('meta.already_confirmed', false)->assertJsonPath('meta.entitlements_granted', 3)
            ->assertJsonPath('data.status', 'CONFIRMED');
        for ($i = 0; $i < 5; $i++) {
            $this->postJson(self::P."/$pid/confirm")->assertOk()->assertJsonPath('meta.already_confirmed', true)->assertJsonPath('meta.entitlements_granted', 0);
        }
        $this->assertSame(3, $this->entitlementCount());
        $this->assertSame(1, AuditLog::where('action', 'payment.confirmed')->count());
        $this->assertSame($this->admin->id, Payment::firstOrFail()->confirmed_by);
    }

    public function test_mark_failed_requires_a_reason_and_respects_the_state_machine(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $pid = $order->payments()->firstOrFail()->public_id;
        $this->asAdmin();

        $this->postJson(self::P."/$pid/fail")->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->postJson(self::P."/$pid/fail", ['reason' => 'Transfer not received'])->assertOk()->assertJsonPath('data.payment_status', 'FAILED')
            ->assertJsonPath('data.status', 'PENDING');
        $this->audit('payment.failed');
        $this->postJson(self::P."/$pid/fail", ['reason' => 'Transfer not received'])->assertOk()->assertJsonPath('meta.outcome', 'ignored');

        // A failed manual payment can still be verified later (FAILED -> PAID).
        $this->postJson(self::P."/$pid/confirm")->assertOk()->assertJsonPath('data.status', 'CONFIRMED');
        $this->postJson(self::P."/$pid/fail", ['reason' => 'too late'])->assertStatus(409)->assertJsonPath('reason', 'invalid_transition');
        $this->assertSame(1, $this->entitlementCount());
    }
}
