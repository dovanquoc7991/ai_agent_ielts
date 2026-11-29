<?php

namespace Tests\Feature\Commerce;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementStatus;
use App\Models\Order;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Cart\CartService;
use App\Services\Payments\PaymentConfirmationService;
use Illuminate\Support\Carbon;

/**
 * Queue rule clarified by the product owner (2026-11-29): only subscriptions (TIME_ACCESS) queue, and only
 * behind other subscriptions. Test packs and hybrids always start immediately. A refunded subscription lets the
 * queued ones move up.
 */
class SubscriptionQueueTest extends CommerceTestCase
{
    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** One paid order per call, so queueing happens across purchases (the real-world case). */
    private function buyOne(User $u, $package): UserEntitlement
    {
        $order = $this->placeOrder($u, [$package]);
        $this->pay($order);

        return UserEntitlement::query()->whereIn('order_item_id', $order->items()->select('id'))->firstOrFail();
    }

    public function test_subscription_bought_while_holding_an_expiring_test_pack_starts_now(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $u = $this->customer();
        $pack = $this->buyOne($u, $this->pkg(['tests_total' => 10, 'validity_value' => 6, 'validity_unit' => 'MONTH', 'expires_with_duration' => true]));
        $sub = $this->buyOne($u, $this->pkg([], 'monthly'));

        $this->assertSame(EntitlementKind::HYBRID, $pack->kind);
        $this->assertSame('2027-03-01 09:00:00', $sub->starts_at->toDateTimeString());
        $this->assertSame('2027-04-01 09:00:00', $sub->expires_at->toDateTimeString());
        $this->assertFalse($sub->metadata['queued']);
    }

    public function test_hybrid_bought_during_a_yearly_subscription_starts_now(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $u = $this->customer();
        $this->buyOne($u, $this->pkg([], 'yearly'));
        $hybrid = $this->buyOne($u, $this->pkg([], 'hybrid'));

        $this->assertSame(EntitlementKind::HYBRID, $hybrid->kind);
        $this->assertSame('2027-03-01 09:00:00', $hybrid->starts_at->toDateTimeString());
        $this->assertSame('2027-04-01 09:00:00', $hybrid->expires_at->toDateTimeString());
    }

    public function test_subscription_still_queues_behind_another_subscription(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $u = $this->customer();
        $this->buyOne($u, $this->pkg(['tests_total' => 5, 'validity_value' => 2, 'validity_unit' => 'YEAR', 'expires_with_duration' => true]));
        $first = $this->buyOne($u, $this->pkg([], 'monthly'));
        $second = $this->buyOne($u, $this->pkg([], 'monthly'));

        $this->assertSame('2027-03-01 09:00:00', $first->starts_at->toDateTimeString(), 'the 2-year test pack does not delay it');
        $this->assertSame('2027-04-01 09:00:00', $second->starts_at->toDateTimeString());
        $this->assertSame('2027-05-01 09:00:00', $second->expires_at->toDateTimeString());
        $this->assertTrue($second->metadata['queued']);
    }

    public function test_refunding_the_running_subscription_moves_the_queued_one_up(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $u = $this->customer();
        $a = $this->buyOne($u, $this->pkg([], 'monthly'));
        $b = $this->buyOne($u, $this->pkg([], 'monthly'));
        $c = $this->buyOne($u, $this->pkg([], 'yearly'));
        $this->assertSame('2027-04-01 09:00:00', $b->starts_at->toDateTimeString());

        Carbon::setTestNow('2027-03-10 12:00:00');
        $orderA = Order::query()->whereHas('items', fn ($q) => $q->whereKey($a->order_item_id))->firstOrFail();
        app(PaymentConfirmationService::class)->refund($orderA->payments()->firstOrFail(), $this->adminCtx());

        $this->assertSame(EntitlementStatus::REVOKED, $a->fresh()->status);
        $b->refresh();
        $c->refresh();
        $this->assertSame('2027-03-10 12:00:00', $b->starts_at->toDateTimeString(), 'B starts at the refund, not on Apr 1');
        $this->assertSame('2027-04-10 12:00:00', $b->expires_at->toDateTimeString(), 'B keeps its one month');
        $this->assertSame('2027-04-10 12:00:00', $c->starts_at->toDateTimeString(), 'C follows B without a gap');
        $this->assertSame('2028-04-10 12:00:00', $c->expires_at->toDateTimeString());
        $this->assertTrue($b->isUsable());
    }

    public function test_refunding_a_test_pack_does_not_move_subscriptions(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $u = $this->customer();
        $pack = $this->buyOne($u, $this->pkg(['tests_total' => 5]));
        $this->buyOne($u, $this->pkg([], 'monthly'));
        $queued = $this->buyOne($u, $this->pkg([], 'monthly'));

        $orderPack = Order::query()->whereHas('items', fn ($q) => $q->whereKey($pack->order_item_id))->firstOrFail();
        app(PaymentConfirmationService::class)->refund($orderPack->payments()->firstOrFail(), $this->adminCtx());

        $this->assertSame('2027-04-01 09:00:00', $queued->fresh()->starts_at->toDateTimeString());
    }

    public function test_same_idempotency_key_replays_when_the_first_request_committed_in_between(): void
    {
        $u = $this->customer();
        $winner = $this->placeOrder($u, [$this->pkg(['tests_total' => 10])]);
        $this->addToCart($u, $this->pkg(['tests_total' => 5]))->assertSuccessful();

        // Race: this request passed the early key lookup, then the first request (same key) committed its order
        // and emptied the cart. The mock commits that winner at the moment preflight reads the cart.
        $this->partialMock(CartService::class, function ($m) use ($winner) {
            $m->shouldReceive('view')->andReturnUsing(function () use ($winner) {
                $winner->forceFill([
                    'idempotency_key' => 'dbl-click-1',
                    'idempotency_fingerprint' => hash('sha256', 'method=manual'),
                ])->save();

                return ['items' => [], 'coupon_removed_reason' => null, 'has_unavailable_items' => false];
            });
        });

        $this->checkoutApi($u, [], 'dbl-click-1')->assertOk()
            ->assertHeader('Idempotent-Replayed', 'true')
            ->assertJsonPath('data.id', $winner->public_id);
        $this->assertSame(1, Order::where('user_id', $u->id)->count());
    }
}
