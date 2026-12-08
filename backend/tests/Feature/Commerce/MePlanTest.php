<?php

namespace Tests\Feature\Commerce;

use App\Enums\PlanTier;
use App\Models\ExamAttempt;
use App\Models\User;
use Illuminate\Support\Carbon;

/** `GET /api/v1/me/plan` and the tier snapshot written at purchase (ADR-018). */
class MePlanTest extends CommerceTestCase
{
    public function test_guests_are_rejected_and_onboarding_is_not_required(): void
    {
        $this->getJson('/api/v1/me/plan')->assertUnauthorized();

        $user = $this->customer(['onboarding_completed_at' => null]);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.tier', 'FREE');
    }

    public function test_free_plan_shape_with_used_and_open_counts(): void
    {
        $this->travelTo(Carbon::parse('2026-12-10 12:00:00', 'UTC'));
        $user = $this->customer();
        $other = $this->customer();
        $make = fn (User $u, string $mode, array $attrs) => ExamAttempt::factory()->create($attrs + ['user_id' => $u->id, 'mode' => $mode]);
        $make($user, 'SKILL_TEST', ['status' => 'SUBMITTED', 'counted_at' => now()->subDay()]);
        $make($user, 'SKILL_TEST', ['status' => 'IN_PROGRESS']); // open, not counted yet
        $make($user, 'SKILL_TEST', ['status' => 'VOIDED', 'counted_at' => now()->subDays(2)]); // it was used: still counts
        $make($user, 'SKILL_TEST', ['status' => 'SUBMITTED', 'counted_at' => Carbon::parse('2026-11-30 16:59:59', 'UTC')]); // Nov in Vietnam
        $make($user, 'PART_TEST', ['status' => 'SUBMITTED', 'counted_at' => Carbon::parse('2026-11-30 17:00:00', 'UTC')]); // Dec 1st 00:00 +07
        $make($other, 'SKILL_TEST', ['status' => 'SUBMITTED', 'counted_at' => now()]);

        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertExactJson(['data' => [
            'tier' => 'FREE', 'resets_at' => '2026-12-31T17:00:00+00:00', 'timezone' => 'Asia/Ho_Chi_Minh',
            'quotas' => [
                'SKILL_TEST' => ['limit' => 3, 'used' => 2, 'open' => 1, 'remaining' => 0],
                'PART_TEST' => ['limit' => 5, 'used' => 1, 'open' => 0, 'remaining' => 4],
                'FULL_MOCK' => ['limit' => 1, 'used' => 0, 'open' => 0, 'remaining' => 1],
            ],
        ]]);
    }

    public function test_a_purchased_subscription_snapshots_its_tier_and_later_package_edits_do_not_change_it(): void
    {
        $user = $this->customer();
        $package = $this->pkg(['tier' => PlanTier::PLUS, 'status' => 'ACTIVE'], 'monthly');
        $this->pay($this->placeOrder($user, [$package]));

        $this->assertSame(PlanTier::PLUS, $user->entitlements()->firstOrFail()->tier);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.tier', 'PLUS')
            ->assertJsonPath('data.quotas.FULL_MOCK.limit', 30)->assertJsonPath('data.quotas.SKILL_TEST.limit', 50)
            ->assertJsonPath('data.quotas.PART_TEST.limit', 70);

        $package->update(['tier' => PlanTier::PREMIUM]);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertJsonPath('data.tier', 'PLUS');
        $this->assertSame('PLUS', $user->entitlements()->firstOrFail()->orderItem->entitlement_plan['tier']);
    }

    public function test_premium_is_unlimited_and_the_overview_carries_the_same_block(): void
    {
        $user = $this->customer();
        $this->pay($this->placeOrder($user, [$this->pkg(['tier' => PlanTier::PREMIUM, 'status' => 'ACTIVE'], 'yearly')]));

        $plan = $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->json('data');
        $this->assertSame('PREMIUM', $plan['tier']);
        $this->assertSame(['limit' => null, 'used' => 0, 'open' => 0, 'remaining' => null], $plan['quotas']['FULL_MOCK']);
        $this->actingAs($user)->getJson('/api/v1/account/overview')->assertOk()->assertJsonPath('data.plan', $plan);
    }

    public function test_the_plan_lapses_to_free_when_the_subscription_expires(): void
    {
        $user = $this->customer();
        $this->pay($this->placeOrder($user, [$this->pkg(['tier' => PlanTier::PLUS, 'status' => 'ACTIVE'], 'monthly')]));
        $this->travel(32)->days();

        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.tier', 'FREE');
    }
}
