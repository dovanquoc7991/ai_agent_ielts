<?php

namespace Tests\Feature\Commerce;

use App\Enums\CouponRedemptionStatus;
use App\Enums\EntitlementStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Exceptions\ApiProblemException;
use App\Models\AuditLog;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\EntitlementFeature;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentEvent;
use App\Models\UserEntitlement;
use App\Services\Payments\ConfirmationResult;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class PaymentConfirmationTest extends CommerceTestCase
{
    private function svc(): PaymentConfirmationService
    {
        return app(PaymentConfirmationService::class);
    }

    private function webhookCtx(string $eventId, array $extra = []): PaymentConfirmationContext
    {
        return new PaymentConfirmationContext(...($extra + [
            'source' => PaymentConfirmationContext::SOURCE_WEBHOOK, 'eventId' => $eventId, 'signatureValid' => true,
        ]));
    }

    public function test_ten_sequential_confirmations_yield_exactly_one_entitlement_set(): void
    {
        $u = $this->customer();
        $order = $this->placeOrder($u, [[$this->pkg(['max_quantity_per_order' => 3]), 3]]);
        $payment = $order->payments()->firstOrFail();
        $admin = $this->admin();

        $outcomes = [];
        for ($i = 0; $i < 10; $i++) {
            $outcomes[] = $this->svc()->confirmPaid($payment->fresh(), $this->adminCtx($admin))->outcome;
        }

        $this->assertSame(ConfirmationResult::PROCESSED, $outcomes[0]);
        $this->assertSame(array_fill(0, 9, ConfirmationResult::IGNORED), array_slice($outcomes, 1));
        $this->assertSame(3, UserEntitlement::count(), 'quantity 3 => 3 entitlements, once');
        $this->assertSame([1, 2, 3], UserEntitlement::orderBy('sequence')->pluck('sequence')->all());
        $order->refresh();
        $this->assertSame(OrderStatus::CONFIRMED, $order->status);
        $this->assertSame(PaymentStatus::PAID, $order->payment_status);
        $this->assertNotNull($order->fulfilled_at);
        $this->assertSame(1, AuditLog::where('action', 'payment.confirmed')->count());
    }

    public function test_replaying_the_same_event_id_ten_times_is_a_duplicate_no_op(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $payment = $order->payments()->firstOrFail();

        $results = [];
        for ($i = 0; $i < 10; $i++) {
            $results[] = $this->svc()->confirmPaid($payment, $this->webhookCtx('evt_same', ['amount' => $payment->amount]))->outcome;
        }
        $this->assertSame(ConfirmationResult::PROCESSED, $results[0]);
        $this->assertSame(array_fill(0, 9, ConfirmationResult::DUPLICATE), array_slice($results, 1));
        $this->assertSame(1, UserEntitlement::count());
        $this->assertSame(1, PaymentEvent::count());
        $this->assertSame('processed', PaymentEvent::firstOrFail()->result);
    }

    public function test_parallel_style_confirmations_from_stale_instances_yield_one_activation(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(), $this->pkg()]);
        $id = $order->payments()->firstOrFail()->id;

        // Three "workers" all loaded the payment while it was still PENDING (in-memory state is stale).
        $stale = [Payment::find($id), Payment::find($id), Payment::find($id)];
        foreach ($stale as $p) {
            $this->assertSame(PaymentStatus::PENDING, $p->status);
        }

        $r1 = $this->svc()->confirmPaid($stale[0], $this->webhookCtx('evt_A'));
        $r2 = $this->svc()->confirmPaid($stale[1], $this->webhookCtx('evt_B'));   // different event id, same payment
        $r3 = $this->svc()->confirmPaid($stale[2], $this->adminCtx());           // admin racing the webhooks

        $this->assertSame([ConfirmationResult::PROCESSED, ConfirmationResult::IGNORED, ConfirmationResult::IGNORED], [$r1->outcome, $r2->outcome, $r3->outcome]);
        $this->assertSame(2, UserEntitlement::count(), '2 order items => 2 entitlements, exactly once');
        $this->assertSame(1, Payment::query()->where('status', 'PAID')->count());
    }

    public function test_unique_constraint_is_the_last_line_of_defence_when_the_guard_is_bypassed(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->pay($order);
        $this->assertSame(1, UserEntitlement::count());

        // Simulate a corrupted guard: order and payment look unpaid again.
        DB::table('orders')->update(['fulfilled_at' => null, 'status' => 'PENDING', 'payment_status' => 'PENDING']);
        DB::table('payments')->update(['status' => 'PENDING', 'paid_at' => null]);

        try {
            $this->pay($order);
            $this->fail('duplicate activation must not succeed');
        } catch (UniqueConstraintViolationException) {
            // expected: unique (order_item_id, sequence)
        }
        $this->assertSame(1, UserEntitlement::count());
        $this->assertSame(PaymentStatus::PENDING, $order->payments()->firstOrFail()->status, 'whole transaction rolled back');
    }

    public function test_failure_midway_rolls_back_everything_and_leaves_no_partial_entitlement(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(), $this->pkg(), $this->pkg()]);
        $payment = $order->payments()->firstOrFail();

        $n = 0;
        UserEntitlement::creating(function () use (&$n) {
            if (++$n === 2) {
                throw new \RuntimeException('simulated crash while granting');
            }
        });

        try {
            $this->svc()->confirmPaid($payment, $this->webhookCtx('evt_crash'));
            $this->fail('expected the simulated crash');
        } catch (\RuntimeException $e) {
            $this->assertSame('simulated crash while granting', $e->getMessage());
        }

        $this->assertSame(0, UserEntitlement::count(), 'no partial entitlement set');
        $this->assertSame(0, EntitlementFeature::count());
        $order->refresh();
        $this->assertSame(OrderStatus::PENDING, $order->status);
        $this->assertSame(PaymentStatus::PENDING, $order->payment_status);
        $this->assertNull($order->fulfilled_at);
        $this->assertSame(PaymentStatus::PENDING, $payment->fresh()->status);
        $this->assertNull($payment->fresh()->paid_at);
        $this->assertSame(0, PaymentEvent::count(), 'the event row rolled back too, so the provider retry can succeed');

        // The retry (same event id) now works and yields the full set exactly once.
        $this->assertSame(ConfirmationResult::PROCESSED, $this->svc()->confirmPaid($payment->fresh(), $this->webhookCtx('evt_crash'))->outcome);
        $this->assertSame(3, UserEntitlement::count());
    }

    public function test_status_transition_validity(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $payment = $order->payments()->firstOrFail();

        // PENDING -> REFUNDED is not allowed.
        $this->expectApi('invalid_transition', fn () => $this->svc()->refund($payment, $this->adminCtx()));
        $this->assertSame(PaymentStatus::PENDING, $payment->fresh()->status);

        // PENDING -> FAILED -> PAID is allowed (late settlement).
        $this->assertSame(ConfirmationResult::PROCESSED, $this->svc()->markFailed($payment, $this->adminCtx())->outcome);
        $order->refresh();
        $this->assertSame([OrderStatus::PENDING, PaymentStatus::FAILED], [$order->status, $order->payment_status]);
        $this->assertSame(0, UserEntitlement::count(), 'a failed payment grants nothing');
        $this->assertSame(ConfirmationResult::PROCESSED, $this->svc()->confirmPaid($payment->fresh(), $this->adminCtx())->outcome);
        $this->assertSame(1, UserEntitlement::count());

        // PAID -> FAILED / CANCELLED are not allowed; PAID -> PAID is a no-op.
        $this->expectApi('invalid_transition', fn () => $this->svc()->markFailed($payment->fresh(), $this->adminCtx()));
        $this->expectApi('invalid_transition', fn () => $this->svc()->cancel($payment->fresh(), $this->adminCtx()));
        $this->assertSame(ConfirmationResult::IGNORED, $this->svc()->confirmPaid($payment->fresh(), $this->adminCtx())->outcome);

        // A cancelled payment can never be paid, and a refunded one neither.
        $second = $this->placeOrder($order->user, [$this->pkg()]);
        $p2 = $second->payments()->firstOrFail();
        $this->svc()->cancel($p2, $this->adminCtx());
        $this->assertSame(OrderStatus::CANCELLED, $second->fresh()->status);
        $this->expectApi('invalid_transition', fn () => $this->svc()->confirmPaid($p2->fresh(), $this->adminCtx()));
        $this->assertSame(1, UserEntitlement::count());

        $this->svc()->refund($payment->fresh(), $this->adminCtx());
        $this->expectApi('invalid_transition', fn () => $this->svc()->confirmPaid($payment->fresh(), $this->adminCtx()));
    }

    public function test_amount_and_currency_mismatch_are_rejected_without_side_effects(): void
    {
        $order = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 5000])]);
        $payment = $order->payments()->firstOrFail();

        $this->expectApi('amount_mismatch', fn () => $this->svc()->confirmPaid($payment, $this->webhookCtx('evt_low', ['amount' => 100])), 422);
        $this->expectApi('amount_mismatch', fn () => $this->svc()->confirmPaid($payment, $this->webhookCtx('evt_cur', ['amount' => 5000, 'currency' => 'EUR'])), 422);
        $this->assertSame(0, UserEntitlement::count());
        $this->assertSame(0, PaymentEvent::count());
        $this->assertSame(PaymentStatus::PENDING, $payment->fresh()->status);
    }

    public function test_provider_reference_is_set_once_and_unique_per_provider(): void
    {
        $a = $this->placeOrder($this->customer(), [$this->pkg()]);
        $b = $this->placeOrder($this->customer(), [$this->pkg()]);
        $pa = $a->payments()->firstOrFail();
        $pb = $b->payments()->firstOrFail();

        $this->svc()->confirmPaid($pa, new PaymentConfirmationContext('admin', actor: $this->admin(), providerReference: 'BANK-123'));
        $this->assertSame('BANK-123', $pa->fresh()->provider_reference);
        $this->expectApi('reference_in_use', fn () => $this->svc()->confirmPaid($pb, new PaymentConfirmationContext('admin', actor: $this->admin(), providerReference: 'BANK-123')));
        $this->assertSame(PaymentStatus::PENDING, $pb->fresh()->status);
    }

    // ---- refunds (decision #7) ----

    public function test_full_refund_revokes_entitlements_and_releases_the_coupon(): void
    {
        $u = $this->customer();
        $coupon = CouponCode::factory()->create(['code' => 'R10']);
        $this->addToCart($u, $this->pkg(['price_amount' => 10000]));
        $this->postJson('/api/v1/cart/coupon', ['code' => 'R10'])->assertOk();
        $order = Order::where('public_id', $this->checkoutApi($u)->json('data.id'))->firstOrFail();
        $this->pay($order);
        $this->assertSame(1, $coupon->fresh()->times_redeemed);

        $r = $this->svc()->refund($order->payments()->firstOrFail(), $this->adminCtx());

        $this->assertSame(ConfirmationResult::PROCESSED, $r->outcome);
        $this->assertSame(EntitlementStatus::REVOKED, UserEntitlement::firstOrFail()->status);
        $this->assertNotNull(UserEntitlement::firstOrFail()->revoked_at);
        $this->assertFalse(UserEntitlement::query()->usable()->exists());
        $order->refresh();
        $this->assertSame([OrderStatus::REFUNDED, PaymentStatus::REFUNDED], [$order->status, $order->payment_status]);
        $this->assertNotNull($order->refunded_at);
        $this->assertSame(CouponRedemptionStatus::RELEASED, CouponRedemption::firstOrFail()->status);
        $this->assertSame(0, $coupon->fresh()->times_redeemed);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.refunded']);

        $detail = $this->actingAs($u)->getJson("/api/v1/account/orders/{$order->public_id}")->assertOk()->assertJsonPath('data.status', 'REFUNDED');
        $this->assertNotNull($detail->json('data.refunded_at'));
        $this->getJson('/api/v1/account/packages?status=expired')->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', 'REVOKED');
    }

    public function test_partial_refund_or_consumed_tests_need_an_admin_decision(): void
    {
        $u = $this->customer();
        $order = $this->placeOrder($u, [$this->pkg(['price_amount' => 5000])]);
        $this->pay($order);
        $payment = $order->payments()->firstOrFail();

        // Partial refund: nothing changes, flagged for review.
        $r = $this->svc()->refund($payment, $this->webhookCtx('evt_partial', ['refundAmount' => 1000]));
        $this->assertSame(ConfirmationResult::NEEDS_REVIEW, $r->outcome);
        $this->assertSame(PaymentStatus::PAID, $payment->fresh()->status);
        $this->assertSame(EntitlementStatus::ACTIVE, UserEntitlement::firstOrFail()->status);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.refund_needs_review']);

        // Consumed tests: automatic refund is refused...
        UserEntitlement::query()->update(['tests_used' => 2]);
        $this->assertSame(ConfirmationResult::NEEDS_REVIEW, $this->svc()->refund($payment->fresh(), $this->webhookCtx('evt_consumed'))->outcome);
        $this->assertSame(EntitlementStatus::ACTIVE, UserEntitlement::firstOrFail()->status);

        // ...unless an admin explicitly decides to revoke.
        $ctx = new PaymentConfirmationContext('admin', actor: $this->admin(), allowConsumedRefund: true);
        $this->assertSame(ConfirmationResult::PROCESSED, $this->svc()->refund($payment->fresh(), $ctx)->outcome);
        $this->assertSame(EntitlementStatus::REVOKED, UserEntitlement::firstOrFail()->status);
    }

    public function test_cancel_and_failed_payments_never_grant_and_do_not_redeem_coupons(): void
    {
        $u = $this->customer();
        $coupon = CouponCode::factory()->create(['code' => 'NOPE']);
        $this->addToCart($u, $this->pkg(['price_amount' => 10000]));
        $this->postJson('/api/v1/cart/coupon', ['code' => 'NOPE']);
        $order = Order::where('public_id', $this->checkoutApi($u)->json('data.id'))->firstOrFail();

        $this->svc()->markFailed($order->payments()->firstOrFail(), $this->adminCtx());
        $this->assertSame(0, UserEntitlement::count() + CouponRedemption::count());
        $this->assertSame(0, $coupon->fresh()->times_redeemed);
        $this->assertNotNull($order->payments()->firstOrFail()->failed_at);
    }

    /** Assert that $fn throws an ApiProblemException with the given reason and status. */
    private function expectApi(string $reason, callable $fn, int $status = 409): void
    {
        try {
            $fn();
            $this->fail("expected API problem [{$reason}]");
        } catch (ApiProblemException $e) {
            $this->assertSame($reason, $e->apiReason());
            $this->assertSame($status, $e->getStatusCode());
        }
    }
}
