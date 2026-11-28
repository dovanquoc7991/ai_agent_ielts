<?php

namespace Tests\Feature\Admin;

use App\Enums\CouponRedemptionStatus;
use App\Models\CouponCode;
use App\Models\CouponRedemption;

class AdminCouponTest extends AdminTestCase
{
    private const URL = '/api/v1/admin/coupons';

    private function payload(array $over = []): array
    {
        return $over + ['code' => 'save10', 'discount_type' => 'PERCENT', 'discount_value' => 10, 'usage_limit_total' => 100, 'usage_limit_per_user' => 1];
    }

    public function test_create_normalizes_code_and_audits(): void
    {
        $res = $this->asAdmin()->postJson(self::URL, $this->payload(['starts_at' => '2026-01-01T00:00:00Z', 'ends_at' => '2030-01-01T00:00:00Z']))
            ->assertCreated()->assertJsonPath('data.code', 'SAVE10')->assertJsonPath('data.state', 'active')
            ->assertJsonPath('data.usage.times_redeemed', 0)->assertJsonPath('data.usage.remaining', 100);

        $log = $this->audit('coupon.created', $res->json('data.id'));
        $this->assertSame('SAVE10', $log->after['code']);
        $this->assertSame('PERCENT', $log->after['discount_type']);
    }

    public function test_validation(): void
    {
        $this->asAdmin();
        $this->postJson(self::URL, $this->payload(['discount_value' => 150]))->assertStatus(422)->assertJsonValidationErrors('discount_value');
        $this->postJson(self::URL, $this->payload(['discount_value' => 0]))->assertStatus(422);
        $this->postJson(self::URL, $this->payload(['discount_type' => 'FIXED', 'discount_value' => 500, 'max_discount_amount' => 100]))->assertStatus(422)->assertJsonValidationErrors('max_discount_amount');
        $this->postJson(self::URL, $this->payload(['starts_at' => '2026-06-01', 'ends_at' => '2026-05-01']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson(self::URL, $this->payload(['code' => 'bad code!']))->assertStatus(422)->assertJsonValidationErrors('code');
        $this->postJson(self::URL, $this->payload(['usage_limit_per_user' => 0]))->assertStatus(422);
        $this->postJson(self::URL, $this->payload(['applies_to_package_ids' => [9999]]))->assertStatus(422);
        $this->postJson(self::URL, ['code' => 'ONLY'])->assertStatus(422)->assertJsonValidationErrors(['discount_type', 'discount_value']);

        $this->postJson(self::URL, $this->payload())->assertCreated();
        $this->postJson(self::URL, $this->payload(['code' => 'SAVE10']))->assertStatus(422)->assertJsonValidationErrors('code');
        $this->assertSame(1, CouponCode::count());

        $pkg = $this->pkg();
        $this->postJson(self::URL, $this->payload(['code' => 'ONLYONE', 'applies_to_package_ids' => [$pkg->id]]))->assertCreated()
            ->assertJsonPath('data.applies_to_package_ids.0', $pkg->id);
    }

    public function test_update_and_enable_disable_are_audited_with_before_after(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->payload())->json('data.id');

        $this->patchJson(self::URL."/$id", ['discount_value' => 25])->assertOk()->assertJsonPath('data.discount_value', 25);
        $log = $this->audit('coupon.updated', $id);
        $this->assertSame(10, $log->before['discount_value']);
        $this->assertSame(25, $log->after['discount_value']);

        $this->patchJson(self::URL."/$id", ['is_active' => false])->assertOk()->assertJsonPath('data.state', 'disabled');
        $this->assertTrue($this->audit('coupon.disabled', $id)->before['is_active']);
        $this->patchJson(self::URL."/$id", ['is_active' => true])->assertOk()->assertJsonPath('data.state', 'active');
        $this->audit('coupon.enabled', $id);

        // Percent bound is re-checked against the stored type when only the value changes.
        $this->patchJson(self::URL."/$id", ['discount_value' => 101])->assertStatus(422);
    }

    public function test_unused_coupon_can_be_deleted_but_a_redeemed_one_cannot(): void
    {
        $this->asAdmin();
        $unused = $this->postJson(self::URL, $this->payload(['code' => 'UNUSED']))->json('data.id');
        $this->deleteJson(self::URL."/$unused")->assertNoContent();
        $this->assertNull(CouponCode::find($unused));
        $this->assertSame('UNUSED', $this->audit('coupon.deleted', $unused)->before['code']);

        $used = CouponCode::factory()->create(['code' => 'USEDCODE']);
        $order = $this->placeOrder($this->customer(), [$this->pkg()]);
        $this->pay($order);
        CouponRedemption::create(['coupon_code_id' => $used->id, 'user_id' => $order->user_id, 'order_id' => $order->id,
            'discount_amount' => 100, 'redeemed_at' => now(), 'status' => CouponRedemptionStatus::APPLIED]);
        $used->increment('times_redeemed');

        $this->deleteJson(self::URL."/{$used->id}")->assertStatus(409)->assertJsonPath('reason', 'coupon_in_use');
        $this->assertNotNull(CouponCode::find($used->id));
        $this->patchJson(self::URL."/{$used->id}", ['code' => 'RENAMED'])->assertStatus(409)->assertJsonPath('reason', 'coupon_redeemed');
        $this->patchJson(self::URL."/{$used->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.state', 'disabled'); // disable instead

        $this->getJson(self::URL."/{$used->id}")->assertJsonPath('data.usage.times_redeemed', 1)
            ->assertJsonPath('data.usage.unique_users', 1)->assertJsonPath('data.usage.total_discount_amount', 100);
    }

    public function test_list_filters_by_state_search_type_and_paginates(): void
    {
        CouponCode::factory()->create(['code' => 'LIVE1']);
        CouponCode::factory()->create(['code' => 'OFF1', 'is_active' => false]);
        CouponCode::factory()->create(['code' => 'FUTURE1', 'starts_at' => now()->addDay()]);
        CouponCode::factory()->create(['code' => 'OLD1', 'ends_at' => now()->subDay()]);
        CouponCode::factory()->create(['code' => 'FULL1', 'usage_limit_total' => 2, 'times_redeemed' => 2]);
        CouponCode::factory()->fixed(300)->create(['code' => 'FIX1']);
        $this->asAdmin();

        $this->getJson(self::URL)->assertJsonPath('meta.total', 6);
        foreach (['active' => 2, 'disabled' => 1, 'scheduled' => 1, 'expired' => 1, 'exhausted' => 1] as $state => $n) {
            $this->getJson(self::URL."?state=$state")->assertJsonCount($n, 'data');
        }
        $this->getJson(self::URL.'?q=fut')->assertJsonCount(1, 'data')->assertJsonPath('data.0.code', 'FUTURE1');
        $this->getJson(self::URL.'?discount_type=FIXED')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?per_page=4&page=2')->assertJsonCount(2, 'data');
        $this->getJson(self::URL.'?state=nope')->assertStatus(422);
    }
}
