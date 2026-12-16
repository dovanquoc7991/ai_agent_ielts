<?php

namespace Tests\Feature\Subscriptions;

use App\Enums\PlanTier;
use App\Models\ExamAttempt;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use App\Models\User;
use Illuminate\Support\Carbon;
use Tests\Feature\Auth\AuthTestCase;

class MePlanTest extends AuthTestCase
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
        $make($user, 'SKILL_TEST', ['status' => 'IN_PROGRESS']);
        $make($user, 'SKILL_TEST', ['status' => 'VOIDED', 'counted_at' => now()->subDays(2)]);
        $make($user, 'SKILL_TEST', ['status' => 'SUBMITTED', 'counted_at' => Carbon::parse('2026-11-30 16:59:59', 'UTC')]);
        $make($user, 'PART_TEST', ['status' => 'SUBMITTED', 'counted_at' => Carbon::parse('2026-11-30 17:00:00', 'UTC')]);
        $make($other, 'SKILL_TEST', ['status' => 'SUBMITTED', 'counted_at' => now()]);

        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertExactJson(['data' => [
            'tier' => 'FREE', 'resets_at' => '2026-12-31T17:00:00+00:00', 'timezone' => 'Asia/Ho_Chi_Minh',
            'hearts' => [
                'daily_limit' => 5, 'used_today' => 0, 'remaining' => 5,
                'resets_at' => '2026-12-11T00:00:00+07:00', 'timezone' => 'Asia/Ho_Chi_Minh',
                'next_heart_at' => null, 'regen_minutes' => 60,
                'restore' => ['eligible' => false, 'restored_today' => 0, 'restore_cap' => 3, 'items' => 8, 'need_correct' => 7],
            ],
            'quotas' => [
                'SKILL_TEST' => ['limit' => 3, 'used' => 2, 'open' => 1, 'remaining' => 0],
                'PART_TEST' => ['limit' => 5, 'used' => 1, 'open' => 0, 'remaining' => 4],
                'FULL_MOCK' => ['limit' => 1, 'used' => 0, 'open' => 0, 'remaining' => 1],
            ],
        ]]);
    }

    public function test_current_subscription_sets_tier_and_expiration_returns_to_free(): void
    {
        $user = $this->customer();
        $plan = SubscriptionPlan::factory()->create(['tier' => PlanTier::PLUS]);
        $subscription = Subscription::factory()->create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'tier' => PlanTier::PLUS,
        ]);

        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()
            ->assertJsonPath('data.tier', 'PLUS')
            ->assertJsonPath('data.hearts.daily_limit', null)
            ->assertJsonPath('data.hearts.remaining', null)
            ->assertJsonPath('data.hearts.resets_at', null)
            ->assertJsonPath('data.quotas.FULL_MOCK.limit', 30)
            ->assertJsonPath('data.quotas.SKILL_TEST.limit', 50)
            ->assertJsonPath('data.quotas.PART_TEST.limit', 70);

        $subscription->update(['status' => 'EXPIRED', 'current_period_end' => now()->subSecond()]);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.tier', 'FREE');
    }

    public function test_premium_subscription_is_unlimited_and_overview_uses_the_same_plan(): void
    {
        $user = $this->customer();
        $plan = SubscriptionPlan::factory()->create(['tier' => PlanTier::PREMIUM]);
        Subscription::factory()->create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'tier' => PlanTier::PREMIUM,
        ]);

        $planData = $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()->json('data');
        $this->assertSame('PREMIUM', $planData['tier']);
        $this->assertSame([
            'daily_limit' => null, 'used_today' => 0, 'remaining' => null, 'resets_at' => null, 'timezone' => 'Asia/Ho_Chi_Minh',
            'next_heart_at' => null, 'regen_minutes' => null, 'restore' => null,
        ], $planData['hearts']);
        $this->assertSame(['limit' => null, 'used' => 0, 'open' => 0, 'remaining' => null], $planData['quotas']['FULL_MOCK']);
        $this->getJson('/api/v1/account/overview')->assertOk()->assertJsonPath('data.plan', $planData);
    }

    public function test_heart_limit_and_timezone_come_from_config_and_paid_tiers_stay_unlimited(): void
    {
        config(['vocabulary.hearts.daily_limit.FREE' => 3, 'vocabulary.hearts.timezone' => 'UTC']);
        $user = $this->customer();

        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()
            ->assertJsonPath('data.hearts.daily_limit', 3)
            ->assertJsonPath('data.hearts.remaining', 3)
            ->assertJsonPath('data.hearts.timezone', 'UTC');

        Subscription::factory()->create(['user_id' => $user->id, 'tier' => PlanTier::PLUS]);
        $this->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.hearts.daily_limit', null)->assertJsonPath('data.hearts.remaining', null);
    }

    public function test_admins_default_to_premium_without_a_subscription(): void
    {
        $admin = User::factory()->admin()->create(['onboarding_completed_at' => now()]);

        $planData = $this->actingAs($admin)->getJson('/api/v1/me/plan')->assertOk()->json('data');
        $this->assertSame('PREMIUM', $planData['tier']);
        $this->assertNull($planData['hearts']['daily_limit']);
        $this->assertSame(['limit' => null, 'used' => 0, 'open' => 0, 'remaining' => null], $planData['quotas']['FULL_MOCK']);
        $this->getJson('/api/v1/account/overview')->assertOk()->assertJsonPath('data.plan.tier', 'PREMIUM');
    }
}
