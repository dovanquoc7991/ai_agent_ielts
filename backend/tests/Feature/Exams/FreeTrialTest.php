<?php

namespace Tests\Feature\Exams;

use App\Enums\EntitlementStatus;
use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Enums\Skill;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementDeniedException;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Support\Facades\Notification;

/**
 * Free trial (PO decision 2026-12-05): 3 attempts per skill for every customer, Practice and Part Test both count,
 * once per account, no expiry. Charge order at start: paid entitlement, then the skill's trial, then denied.
 */
class FreeTrialTest extends AttemptTestCase
{
    private function trialOf(User $user, string $skill): UserEntitlement
    {
        return UserEntitlement::query()->where('user_id', $user->id)->where('source', 'PROMO')
            ->whereHas('features', fn ($f) => $f->where('feature_key', 'trial_'.strtolower($skill)))->firstOrFail();
    }

    /** A customer holding only the free trial (no paid entitlement). */
    private function trialUser(): User
    {
        $user = User::factory()->create();
        app(EntitlementService::class)->grantTrials($user);

        return $user;
    }

    /** Finishes the running attempt so the next start creates a new one instead of resuming. */
    private function finish(User $user, string $id): void
    {
        $this->submitAttempt($user, $id)->assertOk();
    }

    // -------------------------------------------------------------------------------------------------------------
    // Granting
    // -------------------------------------------------------------------------------------------------------------

    public function test_registering_grants_three_attempts_per_skill_with_a_dedicated_feature_and_no_expiry(): void
    {
        Notification::fake();
        $this->postJson('/api/v1/auth/register', ['name' => 'Ann Lee', 'email' => 'ann@example.test', 'password' => self::PASSWORD, 'password_confirmation' => self::PASSWORD])->assertCreated();

        $user = User::where('email', 'ann@example.test')->firstOrFail();
        $rows = UserEntitlement::where('user_id', $user->id)->with('features')->get();
        $this->assertCount(4, $rows);
        foreach ($rows as $e) {
            $this->assertSame('PROMO', $e->source->value);
            $this->assertSame('TEST_CREDITS', $e->kind->value);
            $this->assertSame(3, $e->tests_total);
            $this->assertNull($e->expires_at);
            $this->assertCount(1, $e->features);
            $this->assertStringStartsWith('trial_', $e->features[0]->feature_key);
        }
        $this->assertEqualsCanonicalizing(['trial_listening', 'trial_reading', 'trial_writing', 'trial_speaking'], $rows->map(fn ($e) => $e->features[0]->feature_key)->all());
        $this->assertSame(['LISTENING', 'READING', 'WRITING', 'SPEAKING'], $rows->sortBy('sequence')->map(fn ($e) => $e->metadata['skill'])->values()->all());
    }

    public function test_backfill_command_grants_existing_customers_once_and_never_again(): void
    {
        $a = User::factory()->create();
        $b = User::factory()->create();
        $admin = User::factory()->admin()->create();

        $this->artisan('entitlements:grant-trials')->assertSuccessful();
        $this->assertSame(4, UserEntitlement::where('user_id', $a->id)->count());
        $this->assertSame(4, UserEntitlement::where('user_id', $b->id)->count());
        $this->assertSame(0, UserEntitlement::where('user_id', $admin->id)->count(), 'only customers');

        // Idempotent, and a used-up / revoked / soft-deleted-and-restored trial is never granted again.
        $this->trialOf($a, 'LISTENING')->update(['tests_used' => 3, 'status' => EntitlementStatus::EXHAUSTED]);
        $this->trialOf($a, 'READING')->update(['status' => EntitlementStatus::REVOKED]);
        $b->delete();
        $b->restore();
        $this->artisan('entitlements:grant-trials')->assertSuccessful();
        $this->artisan('entitlements:grant-trials')->assertSuccessful();
        $this->assertSame(4, UserEntitlement::where('user_id', $a->id)->count());
        $this->assertSame(4, UserEntitlement::where('user_id', $b->id)->count());
        $this->assertSame(3, $this->trialOf($a, 'LISTENING')->tests_used);
    }

    public function test_a_trial_never_satisfies_a_paid_feature_check(): void
    {
        $user = $this->trialUser();
        $entitlements = app(EntitlementService::class);
        foreach (['listening', 'reading', 'practice', '*'] as $feature) {
            $this->assertFalse($entitlements->canAccess($user, $feature, 0), $feature);
        }
        $this->assertFalse($this->actingAs($user)->getJson('/api/v1/account/overview')->json('data.tests_remaining.limited') > 0);
    }

    // -------------------------------------------------------------------------------------------------------------
    // Charging
    // -------------------------------------------------------------------------------------------------------------

    public function test_part_test_charges_paid_credits_first_then_the_trial_then_is_denied(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->trialUser();
        $paid = $this->grant($user, ['listening'], 1);

        $first = $this->begin($user, 'order-key-1');
        $this->assertSame(1, $paid->fresh()->tests_used);
        $this->assertSame(0, $this->trialOf($user, 'LISTENING')->tests_used, 'paid access is used exactly as before');
        $this->finish($user, $first);

        foreach ([1, 2, 3] as $n) {
            $id = $this->begin($user, "trial-key-$n");
            $this->assertSame($n, $this->trialOf($user, 'LISTENING')->tests_used);
            $this->assertSame(1, $paid->fresh()->tests_used);
            $attempt = $this->attemptModel($id);
            $this->assertNotNull($attempt->entitlement_usage_id);
            $this->assertSame('trial_listening', EntitlementUsage::findOrFail($attempt->entitlement_usage_id)->feature_key);
            $this->finish($user, $id);
        }

        $this->startAttempt($user, key: 'denied-key')->assertForbidden()->assertJsonPath('reason', 'entitlement_required');
        $this->assertSame(4, ExamAttempt::count(), 'the denied start left no attempt');
    }

    public function test_practice_consumes_a_trial_attempt_but_not_a_paid_practice_gate(): void
    {
        $this->makeExam(ExamMode::PRACTICE);

        // No paid access: each Practice start burns one trial attempt, the fourth is denied.
        $user = $this->trialUser();
        foreach ([1, 2, 3] as $n) {
            $id = $this->begin($user, "practice-trial-$n");
            $this->assertSame($n, $this->trialOf($user, 'LISTENING')->tests_used);
            $this->finish($user, $id);
        }
        $this->startAttempt($user, key: 'practice-trial-4')->assertForbidden()->assertJsonPath('reason', 'entitlement_required');

        // A paid `practice` gate opens Practice without touching the trial.
        $paid = $this->trialUser();
        $this->grant($paid, ['practice'], 1);
        $id = $this->begin($paid, 'practice-paid-1');
        $this->assertSame(0, $this->trialOf($paid, 'LISTENING')->tests_used);
        $this->assertNull($this->attemptModel($id)->entitlement_usage_id);
        $this->assertSame(0, $this->used($paid) - 0, 'a gate-only start consumes no credit');
    }

    public function test_trials_are_isolated_per_skill(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'trial-listening');
        $reading = $this->makeReadingSet('trial-reading');
        $user = $this->trialUser();
        $this->trialOf($user, 'LISTENING')->update(['tests_used' => 3, 'status' => EntitlementStatus::EXHAUSTED]);

        $this->startAttempt($user, 'trial-listening')->assertForbidden();
        $this->startAttempt($user, $reading->slug)->assertCreated();
        $this->assertSame(1, $this->trialOf($user, 'READING')->tests_used);
        $this->assertSame(3, $this->trialOf($user, 'LISTENING')->tests_used);
    }

    public function test_resume_replay_and_a_second_key_never_consume_the_trial(): void
    {
        $this->makeExam(ExamMode::PRACTICE);
        $user = $this->trialUser();

        $id = $this->begin($user, 'one-key-0001');
        $this->startAttempt($user, key: 'one-key-0001')->assertOk();
        $this->startAttempt($user, key: 'two-key-0001', client: self::CLIENT_B)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk(); // not re-gated as a paid Practice
        $this->assertSame(1, $this->trialOf($user, 'LISTENING')->tests_used);
        $this->assertSame(1, EntitlementUsage::count());
    }

    public function test_the_guarded_update_caps_parallel_consumption_at_three(): void
    {
        $user = $this->trialUser();
        $entitlements = app(EntitlementService::class);

        $won = 0;
        foreach (range(1, 6) as $n) {
            try {
                $entitlements->consume($user, 'trial_listening', "race-$n", 'exam_attempt', $n, 1);
                $won++;
            } catch (EntitlementDeniedException) {
            }
        }
        $this->assertSame(3, $won);
        $this->assertSame(3, $this->trialOf($user, 'LISTENING')->tests_used);
        // Repeating a key charges nothing more.
        $entitlements->consume($user, 'trial_listening', 'race-1', 'exam_attempt', 1, 1);
        $this->assertSame(3, $this->trialOf($user, 'LISTENING')->tests_used);
    }

    // -------------------------------------------------------------------------------------------------------------
    // API: catalog access and dashboard
    // -------------------------------------------------------------------------------------------------------------

    public function test_catalog_and_detail_access_report_the_trial(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'access-listening');
        $this->makeReadingSet('access-reading');

        $user = $this->trialUser();
        $this->assertAccess($user, 'access-listening', ['allowed' => true, 'feature_key' => 'listening', 'cost' => 1, 'via' => 'TRIAL', 'trial_remaining' => 3, 'trial_total' => 3]);

        $id = $this->begin($user, 'access-key');
        $this->assertAccess($user, 'access-listening', ['allowed' => true, 'feature_key' => 'listening', 'cost' => 1, 'via' => 'TRIAL', 'trial_remaining' => 2, 'trial_total' => 3]);
        $this->assertAccess($user, 'access-reading', ['allowed' => true, 'feature_key' => 'reading', 'cost' => 1, 'via' => 'TRIAL', 'trial_remaining' => 3, 'trial_total' => 3]);
        $this->finish($user, $id);

        $this->trialOf($user, 'LISTENING')->update(['tests_used' => 3, 'status' => EntitlementStatus::EXHAUSTED]);
        $this->assertAccess($user, 'access-listening', ['allowed' => false, 'feature_key' => 'listening', 'cost' => 1, 'via' => null, 'trial_remaining' => 0, 'trial_total' => 3]);

        $this->grant($user, ['listening'], 2);
        $this->assertAccess($user, 'access-listening', ['allowed' => true, 'feature_key' => 'listening', 'cost' => 1, 'via' => 'PACKAGE', 'trial_remaining' => 0, 'trial_total' => 3]);

        $nobody = User::factory()->create();
        $this->assertAccess($nobody, 'access-listening', ['allowed' => false, 'feature_key' => 'listening', 'cost' => 1, 'via' => null, 'trial_remaining' => null, 'trial_total' => null]);
    }

    private function assertAccess(User $user, string $slug, array $expected): void
    {
        $list = collect($this->actingAs($user)->getJson('/api/v1/exams?per_page=30')->assertOk()->json('data'))->firstWhere('slug', $slug);
        $this->assertSame($expected, $list['access'], "catalog $slug");
        $this->actingAs($user)->getJson("/api/v1/exams/$slug")->assertOk()->assertJsonPath('data.access', $expected);
    }

    public function test_the_trial_is_not_listed_as_a_package_on_the_customer_dashboard(): void
    {
        $user = $this->trialUser();
        $user->forceFill(['onboarding_completed_at' => now()])->save();

        $this->actingAs($user)->getJson('/api/v1/account/packages')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($user)->getJson('/api/v1/account/overview')->assertOk()
            ->assertJsonPath('data.active_packages_count', 0)->assertJsonPath('data.tests_remaining.limited', 0)->assertJsonPath('data.active_package', null);
    }

    /** A published Reading Part Test with one question (Reading is switched on for the test). */
    private function makeReadingSet(string $slug): ExamSet
    {
        config(['exam.served_skills' => ['LISTENING', 'READING']]);
        $passage = Passage::factory()->create(['frozen_at' => now()]);
        $group = QuestionGroup::factory()->create([
            'skill' => Skill::READING, 'question_type' => QuestionType::TRUE_FALSE_NOT_GIVEN, 'payload' => ['schema_version' => 1],
            'scoring_mode' => ScoringMode::ORDERED, 'passage_id' => $passage->id, 'frozen_at' => now(),
        ]);
        $q = Question::factory()->create(['question_group_id' => $group->id, 'position' => 1, 'payload' => ['schema_version' => 1, 'statement' => 'S']]);
        QuestionAnswer::factory()->create(['question_id' => $q->id, 'value' => 'TRUE', 'normalized' => 'true', 'position' => 1, 'is_primary' => true]);
        $set = ExamSet::factory()->create(['slug' => $slug, 'title' => 'Reading', 'kind' => ExamMode::PART_TEST, 'skill' => Skill::READING, 'module' => Module::ACADEMIC, 'status' => PublicationStatus::PUBLISHED]);
        $version = ExamVersion::factory()->create(['exam_set_id' => $set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(), 'allowed_modes' => ['PART_TEST'], 'content_hash' => hash('sha256', $slug)]);
        $section = ExamSection::factory()->create(['exam_version_id' => $version->id, 'skill' => Skill::READING, 'position' => 1, 'title' => 'Reading']);
        $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => $passage->id]);
        ExamItem::factory()->create(['exam_part_id' => $part->id, 'position' => 1, 'question_group_id' => $group->id, 'number_start' => 1, 'number_end' => 1]);
        $set->update(['current_version_id' => $version->id]);

        return $set->fresh();
    }
}
