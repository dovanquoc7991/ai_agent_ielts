<?php

namespace Tests\Feature\Commerce;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementStatus;
use App\Models\EntitlementFeature;
use App\Models\EntitlementUsage;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementDeniedException;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Gate;

class EntitlementTest extends CommerceTestCase
{
    private function svc(): EntitlementService
    {
        return app(EntitlementService::class);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Buy and pay for packages, returning the user's entitlements in creation order. */
    private function buy(User $u, array $packages)
    {
        $this->pay($this->placeOrder($u, $packages));

        return UserEntitlement::where('user_id', $u->id)->orderBy('id')->get();
    }

    public function test_type_a_test_quantity_grants_credits_without_expiry(): void
    {
        $u = $this->customer();
        [$e] = $this->buy($u, [$this->pkg(['tests_total' => 20])])->all();

        $this->assertSame(EntitlementKind::TEST_CREDITS, $e->kind);
        $this->assertSame([20, 0, false, null], [$e->tests_total, $e->tests_used, $e->is_unlimited_tests, $e->expires_at]);
        $this->assertSame('PURCHASE', $e->source->value);
        $this->assertNotNull($e->starts_at);
        $this->assertSame('ACTIVE', $e->effectiveState());
        $this->assertSame(['*'], $e->features()->pluck('feature_key')->all());
        $this->assertSame(20, $e->testsRemaining());
    }

    public function test_type_a_with_validity_expires_only_when_the_package_flag_says_so(): void
    {
        $u = $this->customer();
        $with = $this->pkg(['tests_total' => 5, 'validity_value' => 30, 'validity_unit' => 'DAY', 'expires_with_duration' => true]);
        $without = $this->pkg(['tests_total' => 5, 'validity_value' => 30, 'validity_unit' => 'DAY', 'expires_with_duration' => false]);

        [$a, $b] = $this->buy($u, [$with, $without])->all();
        $this->assertNotNull($a->expires_at);
        $this->assertSame(EntitlementKind::HYBRID, $a->kind);
        $this->assertNull($b->expires_at, 'pure quantity package keeps its tests (decision #5)');
        $this->assertSame(EntitlementKind::TEST_CREDITS, $b->kind);
    }

    public function test_type_b_and_c_subscriptions_expire_from_activation(): void
    {
        Carbon::setTestNow('2027-01-31 10:00:00');
        $u = $this->customer();
        [$m, $y] = $this->buy($u, [$this->pkg([], 'monthly'), $this->pkg([], 'yearly')])->all();

        $this->assertTrue($m->is_unlimited_tests);
        $this->assertNull($m->tests_total);
        $this->assertSame(EntitlementKind::TIME_ACCESS, $m->kind);
        $this->assertSame('2027-01-31 10:00:00', $m->starts_at->toDateTimeString());
        $this->assertSame('2027-02-28 10:00:00', $m->expires_at->toDateTimeString()); // no month overflow
        // The yearly one queues behind the monthly (decision #6): starts when it ends, then lasts a year.
        $this->assertSame('2027-02-28 10:00:00', $y->starts_at->toDateTimeString());
        $this->assertSame('2028-02-28 10:00:00', $y->expires_at->toDateTimeString());
        $this->assertTrue($y->is_unlimited_tests);
    }

    public function test_type_d_hybrid_limited_tests_with_duration(): void
    {
        $u = $this->customer();
        [$h] = $this->buy($u, [$this->pkg(['tests_total' => 10], 'hybrid')])->all();
        $this->assertSame(EntitlementKind::HYBRID, $h->kind);
        $this->assertSame([10, false], [$h->tests_total, $h->is_unlimited_tests]);
        $this->assertNotNull($h->expires_at);
    }

    public function test_type_d_unlimited_practice_with_a_year(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['type' => 'HYBRID', 'tests_total' => null, 'unlimited_tests' => true, 'validity_value' => 1, 'validity_unit' => 'YEAR']);
        [$h] = $this->buy($u, [$p])->all();
        $this->assertSame(EntitlementKind::TIME_ACCESS, $h->kind);
        $this->assertTrue($h->is_unlimited_tests);
        $this->assertSame($h->starts_at->copy()->addYear()->toDateTimeString(), $h->expires_at->toDateTimeString());
    }

    public function test_hybrid_enforces_both_limits(): void
    {
        $u = $this->customer();
        $this->buy($u, [$this->pkg(['tests_total' => 2], 'hybrid')]);

        // Limit 1: tests.
        $this->assertTrue($this->svc()->canAccess($u));
        $this->svc()->consume($u);
        $this->svc()->consume($u);
        $this->assertFalse($this->svc()->canAccess($u), 'tests exhausted while the duration is still running');
        try {
            $this->svc()->consume($u);
            $this->fail('third consume must be denied');
        } catch (EntitlementDeniedException) {
        }
        $this->assertSame(2, UserEntitlement::firstOrFail()->tests_used);
        $this->assertSame('EXHAUSTED', UserEntitlement::firstOrFail()->effectiveState());

        // Limit 2: duration, with tests still left.
        $v = $this->customer();
        $this->buy($v, [$this->pkg(['tests_total' => 5], 'hybrid')]);
        $this->assertTrue($this->svc()->canAccess($v));
        Carbon::setTestNow(now()->addMonths(2));
        $this->assertFalse($this->svc()->canAccess($v), 'duration elapsed while tests remain');
        $this->expectException(EntitlementDeniedException::class);
        $this->svc()->consume($v);
    }

    public function test_expired_entitlement_denies_access_even_if_the_sweep_has_not_run(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'expires_at' => now()->addDay(), 'is_unlimited_tests' => true, 'tests_total' => null]);
        $this->assertTrue($this->svc()->canAccess($u));

        $e->update(['expires_at' => now()->subSecond()]); // stored status still ACTIVE
        $this->assertSame(EntitlementStatus::ACTIVE, $e->fresh()->status);
        $this->assertFalse($this->svc()->canAccess($u));
        $this->assertFalse(Gate::forUser($u)->allows('access-feature', 'listening'));
        $this->assertSame('EXPIRED', $e->fresh()->effectiveState());

        $this->assertFalse($this->svc()->canAccess($this->customer()), 'user without entitlements');
        UserEntitlement::factory()->expired()->create(['user_id' => $u->id]);
        UserEntitlement::factory()->exhausted()->create(['user_id' => $u->id]);
        $this->assertFalse($this->svc()->canAccess($u));
        // Revoked and suspended never grant access.
        foreach ([EntitlementStatus::REVOKED, EntitlementStatus::SUSPENDED] as $s) {
            UserEntitlement::factory()->create(['user_id' => $u->id, 'status' => $s]);
        }
        $this->assertFalse($this->svc()->canAccess($u));
        // Scheduled (future start) does not grant access yet.
        UserEntitlement::factory()->create(['user_id' => $u->id, 'starts_at' => now()->addDay()]);
        $this->assertFalse($this->svc()->canAccess($u));
    }

    public function test_expiry_is_visible_in_account_endpoints_as_restricted(): void
    {
        $u = $this->customer();
        $this->buy($u, [$this->pkg([], 'monthly')]);
        Carbon::setTestNow(now()->addMonths(2));

        $this->actingAs($u)->getJson('/api/v1/account/packages?status=active')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/account/packages?status=expired')->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', 'EXPIRED');
        $this->getJson('/api/v1/account/overview')->assertJsonPath('data.active_packages_count', 0)->assertJsonPath('data.active_package', null);
    }

    public function test_quantity_packages_stack_and_each_unit_is_its_own_entitlement(): void
    {
        $u = $this->customer();
        $a = $this->pkg(['tests_total' => 10, 'max_quantity_per_order' => 5]);
        $this->buy($u, [[$a, 3]]);
        $this->buy($u, [[$a, 1]]);

        $this->assertSame(4, UserEntitlement::count());
        $this->actingAs($u)->getJson('/api/v1/account/overview')->assertJsonPath('data.tests_remaining.limited', 40)->assertJsonPath('data.active_packages_count', 4);
        // 40 tests available through the service.
        for ($i = 0; $i < 40; $i++) {
            $this->svc()->consume($u);
        }
        $this->assertFalse($this->svc()->canAccess($u));
        $this->assertSame(40, EntitlementUsage::count());
    }

    public function test_time_based_packages_queue_behind_the_current_one(): void
    {
        $u = $this->customer();
        $m = $this->pkg([], 'monthly');
        [$first] = $this->buy($u, [$m])->all();
        $both = $this->buy($u, [$m]);
        $second = $both[1];

        $this->assertSame($first->expires_at->toDateTimeString(), $second->starts_at->toDateTimeString());
        $this->assertSame($second->starts_at->copy()->addMonth()->toDateTimeString(), $second->expires_at->toDateTimeString());
        $this->assertTrue($second->metadata['queued']);
        $this->assertSame('SCHEDULED', $second->effectiveState());
        // Queued entitlement is not usable yet, the first one is.
        $this->assertSame($first->id, $this->svc()->findUsable($u)->id);

        // Once the first lapses the queued one takes over.
        Carbon::setTestNow($first->expires_at->copy()->addMinute());
        $this->assertSame($second->id, $this->svc()->findUsable($u)->id);
    }

    public function test_consumption_prefers_time_limited_then_unlimited_to_preserve_credits(): void
    {
        $u = $this->customer();
        $credits = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 5, 'expires_at' => null]);
        $sub = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => null, 'is_unlimited_tests' => true, 'expires_at' => now()->addMonth()]);

        $this->assertSame($sub->id, $this->svc()->consume($u)->id);
        $this->assertSame(0, $credits->fresh()->tests_used, 'credits are preserved while a subscription covers the access');
        Carbon::setTestNow(now()->addMonths(2));
        $this->assertSame($credits->id, $this->svc()->consume($u)->id);
    }

    public function test_consume_is_atomic_never_overspends_and_writes_a_ledger(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 3]);

        $ok = 0;
        $denied = 0;
        for ($i = 0; $i < 8; $i++) {
            try {
                $this->svc()->consume($u, 'listening', null, 'attempt', $i);
                $ok++;
            } catch (EntitlementDeniedException) {
                $denied++;
            }
        }
        $this->assertSame([3, 5], [$ok, $denied]);
        $this->assertSame(3, $e->fresh()->tests_used);
        $this->assertSame(3, EntitlementUsage::count());
        $usage = EntitlementUsage::orderBy('id')->first();
        $this->assertSame(['listening', 'TEST_CONSUMED', 1, 'attempt', $u->id, $e->id], [
            $usage->feature_key, $usage->usage_type, $usage->quantity, $usage->reference_type, $usage->user_id, $usage->user_entitlement_id,
        ]);
    }

    public function test_stale_view_cannot_double_spend_the_last_test(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 1]);
        // Two workers both saw "1 remaining" earlier; the atomic guarded UPDATE lets only one win.
        $viewA = UserEntitlement::find($e->id);
        $viewB = UserEntitlement::find($e->id);
        $this->assertTrue($viewA->isUsable() && $viewB->isUsable());

        $this->svc()->consume($u);
        $this->assertSame(1, $e->fresh()->tests_used);
        $this->expectException(EntitlementDeniedException::class);
        $this->svc()->consume($u);
    }

    public function test_consume_idempotency_key_does_not_charge_twice(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 5]);

        $a = $this->svc()->consume($u, 'mock_test', 'attempt-42');
        $b = $this->svc()->consume($u, 'mock_test', 'attempt-42');
        $this->assertSame($a->id, $b->id);
        $this->assertSame(1, $e->fresh()->tests_used);
        $this->assertSame(1, EntitlementUsage::count());
        $this->svc()->consume($u, 'mock_test', 'attempt-43');
        $this->assertSame(2, $e->fresh()->tests_used);
    }

    public function test_unlimited_entitlement_consumption_is_tracked_but_never_exhausts(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => null, 'is_unlimited_tests' => true]);
        for ($i = 0; $i < 25; $i++) {
            $this->svc()->consume($u);
        }
        $this->assertSame(25, $e->fresh()->tests_used);
        $this->assertTrue($this->svc()->canAccess($u));
        $this->assertNull($e->fresh()->testsRemaining());
    }

    public function test_cost_larger_than_remaining_is_denied_and_not_partially_charged(): void
    {
        $u = $this->customer();
        $e = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 2]);
        $this->assertFalse($this->svc()->canAccess($u, '*', 3));
        try {
            $this->svc()->consume($u, '*', null, null, null, 3);
            $this->fail('cost 3 on 2 remaining must be denied');
        } catch (EntitlementDeniedException) {
        }
        $this->assertSame(0, $e->fresh()->tests_used);
        $this->svc()->consume($u, '*', null, null, null, 2);
        $this->assertSame(2, $e->fresh()->tests_used);
    }

    public function test_feature_scope_is_enforced(): void
    {
        $u = $this->customer();
        $scoped = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 5]);
        EntitlementFeature::create(['user_entitlement_id' => $scoped->id, 'feature_key' => 'listening']);

        $this->assertTrue($this->svc()->canAccess($u, 'listening'));
        $this->assertFalse($this->svc()->canAccess($u, 'speaking'));
        $all = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 5]);
        EntitlementFeature::create(['user_entitlement_id' => $all->id, 'feature_key' => '*']);
        $this->assertTrue($this->svc()->canAccess($u, 'speaking'));
        $this->assertSame($all->id, $this->svc()->consume($u, 'speaking')->id);
    }

    public function test_entitlements_are_per_user(): void
    {
        $a = $this->customer();
        $b = $this->customer();
        UserEntitlement::factory()->create(['user_id' => $a->id]);
        $this->assertTrue($this->svc()->canAccess($a));
        $this->assertFalse($this->svc()->canAccess($b));
        $this->expectException(EntitlementDeniedException::class);
        $this->svc()->consume($b);
    }

    public function test_expire_command_flips_stored_status_and_is_idempotent(): void
    {
        $u = $this->customer();
        $lapsed = UserEntitlement::factory()->create(['user_id' => $u->id, 'expires_at' => now()->subHour()]);
        $spent = UserEntitlement::factory()->create(['user_id' => $u->id, 'tests_total' => 3, 'tests_used' => 3]);
        $live = UserEntitlement::factory()->create(['user_id' => $u->id, 'expires_at' => now()->addDay()]);
        $revoked = UserEntitlement::factory()->create(['user_id' => $u->id, 'status' => EntitlementStatus::REVOKED, 'expires_at' => now()->subHour()]);

        $this->artisan('entitlements:expire')->expectsOutputToContain('Expired: 1, exhausted: 1.')->assertSuccessful();
        $this->assertSame(EntitlementStatus::EXPIRED, $lapsed->fresh()->status);
        $this->assertSame(EntitlementStatus::EXHAUSTED, $spent->fresh()->status);
        $this->assertSame(EntitlementStatus::ACTIVE, $live->fresh()->status);
        $this->assertSame(EntitlementStatus::REVOKED, $revoked->fresh()->status, 'terminal states are untouched');

        $this->artisan('entitlements:expire')->expectsOutputToContain('Expired: 0, exhausted: 0.')->assertSuccessful();
    }

    public function test_expire_command_is_registered_in_the_scheduler(): void
    {
        $this->artisan('schedule:list')->expectsOutputToContain('entitlements:expire')->assertSuccessful();
    }
}
