<?php

namespace Tests\Feature\Commerce;

use App\Enums\CouponRedemptionStatus;
use App\Enums\DiscountType;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\User;
use App\Services\Pricing\CouponRejectedException;
use App\Services\Pricing\CouponService;
use App\Services\Pricing\PricingService;

class CouponPricingTest extends CommerceTestCase
{
    private function quote(User $u, array $pairs, ?CouponCode $c = null)
    {
        return app(PricingService::class)->quote($pairs, $u, $c);
    }

    private function cartWith(User $u, int $price, string $code): void
    {
        $this->addToCart($u, $this->pkg(['price_amount' => $price]))->assertOk();
        $this->postJson('/api/v1/cart/coupon', ['code' => $code]);
    }

    public function test_percentage_discount_rounds_down_in_integer_minor_units(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 999]);
        $c = CouponCode::factory()->create(['discount_value' => 15]); // 149.85 -> 149

        $r = $this->quote($u, [[$p, 1]], $c);
        $this->assertSame([999, 149, 850], [$r->subtotal, $r->discount, $r->total]);
        $this->assertSame('USD', $r->currency);
    }

    public function test_fixed_discount_and_never_below_zero(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 300]);

        $r = $this->quote($u, [[$p, 1]], CouponCode::factory()->fixed(500)->create());
        $this->assertSame([300, 300, 0], [$r->subtotal, $r->discount, $r->total]);

        $r = $this->quote($u, [[$p, 1]], CouponCode::factory()->create(['discount_value' => 100]));
        $this->assertSame(0, $r->total);
        $this->assertTrue($r->total >= 0 && ! $r->requiresPayment());
    }

    public function test_max_discount_cap_min_order_and_package_scope(): void
    {
        $u = $this->customer();
        $a = $this->pkg(['price_amount' => 10000]);
        $b = $this->pkg(['price_amount' => 5000]);

        $capped = CouponCode::factory()->create(['discount_value' => 50, 'max_discount_amount' => 1200]);
        $this->assertSame(1200, $this->quote($u, [[$a, 1]], $capped)->discount);

        $min = CouponCode::factory()->create(['min_order_amount' => 20000]);
        try {
            $this->quote($u, [[$a, 1]], $min);
            $this->fail('min order not enforced');
        } catch (CouponRejectedException $e) {
            $this->assertSame(CouponRejectedException::MIN_ORDER, $e->detail);
        }
        // Exactly at the minimum: allowed (5% of 20000).
        $this->assertSame(1000, $this->quote($u, [[$a, 2]], CouponCode::factory()->create(['min_order_amount' => 20000, 'discount_value' => 5]))->discount);

        $scoped = CouponCode::factory()->create(['discount_value' => 10, 'applies_to_package_ids' => [$b->id]]);
        $this->assertSame(500, $this->quote($u, [[$a, 1], [$b, 1]], $scoped)->discount); // only package b is eligible
        try {
            $this->quote($u, [[$a, 1]], $scoped);
            $this->fail('scope not enforced');
        } catch (CouponRejectedException $e) {
            $this->assertSame(CouponRejectedException::NOT_APPLICABLE, $e->detail);
        }
    }

    public function test_expired_not_started_inactive_and_deleted_coupons_are_rejected_with_one_generic_message(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg(['price_amount' => 1000]));
        $cases = [
            'EXPIRED' => ['ends_at' => now()->subMinute()],
            'FUTURE' => ['starts_at' => now()->addDay()],
            'OFF' => ['is_active' => false],
        ];
        foreach ($cases as $code => $attrs) {
            CouponCode::factory()->create(['code' => $code] + $attrs);
        }
        CouponCode::factory()->create(['code' => 'GONE'])->delete();

        $messages = [];
        foreach (['EXPIRED', 'FUTURE', 'OFF', 'GONE', 'UNKNOWN'] as $code) {
            $r = $this->postJson('/api/v1/cart/coupon', ['code' => $code])->assertStatus(422)->assertJsonPath('reason', 'coupon_invalid');
            $messages[] = $r->json('errors.code.0');
        }
        $this->assertCount(1, array_unique($messages), 'no code enumeration: identical message for every cause');

        // A coupon inside its validity window works.
        CouponCode::factory()->create(['code' => 'LIVE', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay()]);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'LIVE'])->assertOk();
    }

    public function test_expiry_is_checked_internally_with_a_specific_cause(): void
    {
        $u = $this->customer();
        $c = CouponCode::factory()->create(['ends_at' => now()->subSecond()]);
        try {
            app(CouponService::class)->discountFor($c, $u, [1 => 1000]);
            $this->fail('expired coupon accepted');
        } catch (CouponRejectedException $e) {
            $this->assertSame(CouponRejectedException::EXPIRED, $e->detail);
        }
    }

    public function test_total_usage_limit_counts_only_paid_orders(): void
    {
        $coupon = CouponCode::factory()->create(['code' => 'ONCE', 'usage_limit_total' => 1]);
        $p = $this->pkg(['price_amount' => 10000]);

        // Alice has an UNPAID order with the coupon: it must not consume the limit.
        $alice = $this->customer();
        $this->addToCart($alice, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'ONCE'])->assertOk();
        $this->checkoutApi($alice)->assertCreated();
        $this->assertSame(0, CouponRedemption::count());

        $bob = $this->customer();
        $this->addToCart($bob, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'ONCE'])->assertOk();
        $orderB = $this->checkoutApi($bob)->assertCreated()->json('data.id');
        $this->assertSame(0, CouponRedemption::count(), 'redemptions are recorded only when paid');

        // Bob's order gets paid: now the limit is reached.
        $this->pay(Order::where('public_id', $orderB)->firstOrFail());
        $this->assertSame(1, CouponRedemption::count());
        $this->assertSame(1, $coupon->fresh()->times_redeemed);

        $carol = $this->customer();
        $this->addToCart($carol, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'ONCE'])->assertStatus(422)->assertJsonPath('reason', 'coupon_invalid');
    }

    public function test_per_user_limit_is_one_by_default_and_counts_paid_and_pending_orders(): void
    {
        CouponCode::factory()->create(['code' => 'USER1', 'usage_limit_per_user' => null]); // null => decision #13 default of 1
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 10000]);

        $this->addToCart($u, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USER1'])->assertOk();
        $order = $this->checkoutApi($u)->assertCreated()->json('data.id');

        // Reserved by the user's own pending order.
        $this->addToCart($u, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USER1'])->assertStatus(422)->assertJsonPath('reason', 'coupon_already_used');

        // Cancelling the pending order frees the coupon again.
        $this->postJson("/api/v1/account/orders/{$order}/cancel")->assertOk();
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USER1'])->assertOk();
        $second = $this->checkoutApi($u)->assertCreated()->json('data.id');

        // After payment it stays used.
        $this->pay(Order::where('public_id', $second)->firstOrFail());
        $this->addToCart($u, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USER1'])->assertStatus(422)->assertJsonPath('reason', 'coupon_already_used');

        // Another user is unaffected.
        $other = $this->customer();
        $this->addToCart($other, $p);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USER1'])->assertOk();
    }

    public function test_released_redemption_frees_the_limit(): void
    {
        $u = $this->customer();
        $coupon = CouponCode::factory()->create(['usage_limit_total' => 1]);
        $order = Order::factory()->paid()->create(['user_id' => $u->id]);
        CouponRedemption::factory()->create([
            'coupon_code_id' => $coupon->id, 'user_id' => $u->id, 'order_id' => $order->id,
            'status' => CouponRedemptionStatus::RELEASED, 'discount_amount' => 100,
        ]);

        $r = $this->quote($this->customer(), [[$this->pkg(['price_amount' => 1000]), 1]], $coupon);
        $this->assertSame(100, $r->discount);
    }

    public function test_checkout_totals_with_coupon_are_frozen_on_the_order(): void
    {
        $u = $this->customer();
        $this->cartWith($u, 20000, 'X'); // unknown code: ignored
        CouponCode::factory()->create(['code' => 'FIX', 'discount_type' => DiscountType::FIXED, 'discount_value' => 2500]);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'FIX'])->assertOk();

        $this->checkoutApi($u)->assertCreated()
            ->assertJsonPath('data.subtotal.amount', 20000)->assertJsonPath('data.discount.amount', 2500)
            ->assertJsonPath('data.total.amount', 17500)->assertJsonPath('data.coupon_code', 'FIX');
        $this->assertSame(0, CouponRedemption::count());
    }
}
