<?php

namespace Tests\Feature\Exams;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Enums\Skill;
use App\Models\EntitlementFeature;
use App\Models\EntitlementUsage;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementService;
use App\Services\Entitlements\PlanService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Notification;

/**
 * Retired free trial (ADR-018). Nothing grants a trial any more; trial rows granted before ADR-018 stay in the database,
 * are hidden from the customer dashboard, never set a plan and are never charged.
 */
class FreeTrialTest extends AttemptTestCase
{
    /** A trial row exactly as the retired grant wrote it (PROMO, 3 credits, feature `trial_<skill>`). */
    private function legacyTrial(User $user, Skill $skill, ?PlanTier $tier = null): UserEntitlement
    {
        $e = UserEntitlement::factory()->create([
            'user_id' => $user->id, 'source' => EntitlementSource::PROMO, 'kind' => EntitlementKind::TEST_CREDITS,
            'status' => EntitlementStatus::ACTIVE, 'tests_total' => 3, 'tests_used' => 0, 'tier' => $tier,
            'metadata' => ['trial' => true, 'skill' => $skill->value],
        ]);
        EntitlementFeature::create(['user_entitlement_id' => $e->id, 'feature_key' => EntitlementService::trialFeature($skill)]);

        return $e;
    }

    public function test_registering_grants_no_trial_entitlement(): void
    {
        Notification::fake();
        $this->postJson('/api/v1/auth/register', ['name' => 'Ann Lee', 'email' => 'ann@example.test', 'password' => self::PASSWORD, 'password_confirmation' => self::PASSWORD])->assertCreated();

        $user = User::where('email', 'ann@example.test')->firstOrFail();
        $this->assertSame(0, UserEntitlement::where('user_id', $user->id)->count());
        $this->assertSame(PlanTier::FREE, app(PlanService::class)->tierFor($user));
        $this->assertFalse(collect(Artisan::all())->has('entitlements:grant-trials'), 'the backfill command is gone');
    }

    public function test_a_legacy_trial_is_hidden_from_the_dashboard(): void
    {
        $user = User::factory()->create(['onboarding_completed_at' => now()]);
        $this->legacyTrial($user, Skill::LISTENING);
        $this->legacyTrial($user, Skill::READING);

        $this->actingAs($user)->getJson('/api/v1/account/packages')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($user)->getJson('/api/v1/account/overview')->assertOk()
            ->assertJsonPath('data.active_packages_count', 0)->assertJsonPath('data.tests_remaining.limited', 0)
            ->assertJsonPath('data.active_package', null)->assertJsonPath('data.plan.tier', 'FREE');
    }

    public function test_a_legacy_trial_never_sets_a_plan_and_is_never_charged(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        // Even a (hypothetical) tier on a trial row is ignored: trials are PROMO and carry a trial feature.
        $trial = $this->legacyTrial($user, Skill::LISTENING, PlanTier::PREMIUM);

        $this->assertSame(PlanTier::FREE, app(PlanService::class)->tierFor($user));
        $this->startAttempt($user)->assertCreated();
        $this->assertSame(0, $trial->fresh()->tests_used);
        $this->assertSame(0, EntitlementUsage::count());
    }
}
