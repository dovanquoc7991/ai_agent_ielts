<?php

namespace Tests\Feature\Exams;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Enums\Skill;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\Package;
use App\Models\User;
use App\Models\UserEntitlement;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;

/** Attempt start against the monthly plan quota (ADR-018), plus the start mechanics (idempotency, snapshot, timer). */
class AttemptStartQuotaTest extends AttemptTestCase
{
    /** A time-boxed subscription (PURCHASE, unlimited, inside its window) carrying the given tier snapshot. */
    private function subscribe(User $user, ?PlanTier $tier, array $attrs = []): UserEntitlement
    {
        return UserEntitlement::factory()->create($attrs + [
            'user_id' => $user->id, 'source' => EntitlementSource::PURCHASE, 'kind' => EntitlementKind::TIME_ACCESS,
            'tier' => $tier, 'tests_total' => null, 'is_unlimited_tests' => true,
            'starts_at' => now()->subDay(), 'expires_at' => now()->addMonth(),
        ]);
    }

    /** Attempts already counted this month (finished), created directly. */
    private function counted(User $user, ExamMode $mode, int $n, ?Carbon $at = null): void
    {
        ExamAttempt::factory()->count($n)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => $mode, 'status' => 'SUBMITTED',
            'started_at' => ($at ?? now())->copy()->subDays(2), 'counted_at' => $at ?? now(),
        ]);
    }

    private function finish(User $user, string $id): void
    {
        $this->submitAttempt($user, $id)->assertOk();
    }

    // ---- Plan resolution and limits --------------------------------------------------------------------------------

    public function test_free_plan_limits_per_mode_and_the_403_body(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->counted($user, ExamMode::PART_TEST, 5);

        $res = $this->startAttempt($user, key: 'over-quota-1')->assertForbidden();
        $res->assertJsonPath('code', 'forbidden')->assertJsonPath('reason', 'quota_exceeded')
            ->assertJsonPath('links.pricing', '/pricing')
            ->assertJsonPath('quota.mode', 'PART_TEST')->assertJsonPath('quota.tier', 'FREE')
            ->assertJsonPath('quota.limit', 5)->assertJsonPath('quota.used', 5)->assertJsonPath('quota.open', 0)
            ->assertJsonPath('quota.remaining', 0)->assertJsonPath('quota.timezone', 'Asia/Ho_Chi_Minh')
            ->assertJsonStructure(['message', 'request_id', 'quota' => ['resets_at']]);
        $this->assertSame(5, ExamAttempt::count(), 'the refused start left no attempt row');
    }

    public function test_free_limits_are_one_full_mock_three_practice_and_five_part_tests(): void
    {
        $this->makeExam(ExamMode::PRACTICE, slug: 'practice-a');
        $user = User::factory()->create();
        $this->counted($user, ExamMode::PRACTICE, 2);
        $this->finish($user, $this->begin($user, 'practice-3rd'));
        $this->startAttempt($user, key: 'practice-4th')->assertForbidden()->assertJsonPath('quota.limit', 3);

        $this->makeExam(ExamMode::FULL_MOCK, slug: 'mock-a');
        $this->set->update(['skill' => null]);
        $mock = User::factory()->create();
        $this->counted($mock, ExamMode::FULL_MOCK, 1);
        $this->startAttempt($mock, 'mock-a', ExamMode::FULL_MOCK, key: 'mock-2nd')->assertForbidden()->assertJsonPath('quota.limit', 1)
            ->assertJsonPath('quota.mode', 'FULL_MOCK');
        // The quota of one mode does not touch another.
        $this->startAttempt($mock, 'practice-a', ExamMode::PRACTICE, key: 'mock-user-practice')->assertCreated();
    }

    public function test_plus_via_a_time_boxed_purchase_raises_the_limits(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->subscribe($user, PlanTier::PLUS);
        $this->counted($user, ExamMode::PART_TEST, 69);

        $this->begin($user, 'plus-70th');
        $this->assertNull(ExamAttempt::query()->latest('id')->first()->counted_at);
        // 69 counted + 1 open = 70: the next start is refused.
        $this->makeExam(ExamMode::PART_TEST, slug: 'other-part');
        $this->startAttempt($user, 'other-part', key: 'plus-71st')->assertForbidden()
            ->assertJsonPath('quota.tier', 'PLUS')->assertJsonPath('quota.limit', 70)->assertJsonPath('quota.used', 69)->assertJsonPath('quota.open', 1);
    }

    public function test_a_used_up_credit_counter_does_not_drop_a_time_boxed_subscription(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->subscribe($user, PlanTier::PLUS, ['is_unlimited_tests' => false, 'tests_total' => 1, 'tests_used' => 1, 'kind' => EntitlementKind::HYBRID]);
        $this->counted($user, ExamMode::PART_TEST, 5);

        $this->startAttempt($user)->assertCreated();
    }

    public function test_premium_is_unlimited(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, [], unlimited: true, tier: PlanTier::PREMIUM); // ADMIN_GRANT, no expiry
        $this->counted($user, ExamMode::PART_TEST, 200);

        $this->startAttempt($user)->assertCreated();
    }

    public function test_the_highest_tier_wins(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->subscribe($user, PlanTier::PLUS);
        $this->subscribe($user, PlanTier::PREMIUM);
        $this->counted($user, ExamMode::PART_TEST, 100);

        $this->startAttempt($user)->assertCreated();
    }

    public function test_an_expired_scheduled_suspended_or_promo_entitlement_leaves_the_user_on_free(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->subscribe($user, PlanTier::PREMIUM, ['starts_at' => now()->subMonths(2), 'expires_at' => now()->subMinute()]);
        $this->subscribe($user, PlanTier::PREMIUM, ['starts_at' => now()->addDay(), 'expires_at' => now()->addMonth()]);
        $this->subscribe($user, PlanTier::PREMIUM, ['status' => 'SUSPENDED']);
        $this->subscribe($user, PlanTier::PREMIUM, ['source' => EntitlementSource::PROMO]);
        $this->counted($user, ExamMode::PART_TEST, 5);

        $this->startAttempt($user)->assertForbidden()->assertJsonPath('quota.tier', 'FREE');
    }

    public function test_a_legacy_entitlement_without_a_tier_falls_back_to_the_package_tier(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $package = Package::factory()->monthly()->create(['tier' => PlanTier::PREMIUM]);
        $user = User::factory()->create();
        $this->subscribe($user, null, ['package_id' => $package->id]);
        $this->counted($user, ExamMode::PART_TEST, 80);

        $this->startAttempt($user)->assertCreated();

        // A legacy credit pack (no tier anywhere) does not give a plan.
        $credits = User::factory()->create();
        $this->grant($credits, [], 50);
        $this->counted($credits, ExamMode::PART_TEST, 5);
        $this->startAttempt($credits)->assertForbidden()->assertJsonPath('quota.tier', 'FREE');
    }

    // ---- Open attempts, replay, resume ---------------------------------------------------------------------------

    public function test_open_uncounted_attempts_hold_a_slot_and_block_new_starts(): void
    {
        config(['exam.plan_quotas.FREE.PART_TEST' => 2]);
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-1');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-2');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-3');
        $user = User::factory()->create();

        $this->startAttempt($user, 'part-1', key: 'open-key-1')->assertCreated();
        $this->startAttempt($user, 'part-2', key: 'open-key-2')->assertCreated();
        $this->startAttempt($user, 'part-3', key: 'open-key-3')->assertForbidden()->assertJsonPath('quota.used', 0)->assertJsonPath('quota.open', 2);
    }

    public function test_an_open_attempt_past_its_deadline_and_grace_no_longer_holds_a_slot(): void
    {
        config(['exam.plan_quotas.FREE.PART_TEST' => 1]);
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-1');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-2');
        $user = User::factory()->create();
        $this->startAttempt($user, 'part-1', key: 'stale-key-1')->assertCreated();

        $this->travel(2)->hours(); // never answered, deadline long gone: it can never count
        $this->startAttempt($user, 'part-2', key: 'stale-key-2')->assertCreated();
    }

    public function test_replay_and_resume_are_not_new_starts_and_work_when_the_quota_is_used_up(): void
    {
        config(['exam.plan_quotas.FREE.PART_TEST' => 1]);
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user, 'only-one-1');
        $this->putAnswers($user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'mondays')])->assertOk();
        $this->assertNotNull($this->attemptModel($id)->counted_at, 'quota is now fully used');

        $this->startAttempt($user, key: 'only-one-1')->assertOk()->assertHeader('Idempotent-Replayed', 'true')->assertJsonPath('data.id', $id);
        $this->startAttempt($user, key: 'only-one-2', client: self::CLIENT_B)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_A])->assertOk();
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/media/{$this->audio->public_id}/grant", ['client_id' => self::CLIENT_A])->assertOk();
        $this->assertSame(1, ExamAttempt::count());

        // A retake after finishing is a new attempt and is refused.
        $this->finish($user, $id);
        $this->startAttempt($user, key: 'only-one-3')->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');
    }

    public function test_the_month_resets_at_midnight_vietnam_time(): void
    {
        config(['exam.plan_quotas.FREE.PART_TEST' => 1]);
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();

        $this->travelTo(Carbon::parse('2026-12-31 23:59:58', 'Asia/Ho_Chi_Minh')->utc());
        $this->finish($user, $this->begin($user, 'month-end-1'));
        $this->travelTo(Carbon::parse('2026-12-31 23:59:59', 'Asia/Ho_Chi_Minh')->utc());
        $this->startAttempt($user, key: 'month-end-2')->assertForbidden()
            ->assertJsonPath('quota.resets_at', '2026-12-31T17:00:00+00:00');

        $this->travelTo(Carbon::parse('2027-01-01 00:00:00', 'Asia/Ho_Chi_Minh')->utc());
        $this->startAttempt($user, key: 'month-start-1')->assertCreated();
        $this->assertSame('2026-12-31 16:59:58', $this->attemptModel(ExamAttempt::query()->oldest('id')->value('public_id'))->counted_at->utc()->format('Y-m-d H:i:s'));
    }

    public function test_starting_writes_no_entitlement_usage_and_links_no_entitlement(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['entitlement' => ['cost' => 2]]]);
        $user = User::factory()->create();
        $e = $this->grant($user, ['listening'], 3);

        $this->startAttempt($user, key: 'no-usage-1')->assertCreated()->assertJsonPath('data.status', 'IN_PROGRESS');
        $attempt = ExamAttempt::firstOrFail();
        $this->assertNull($attempt->entitlement_id);
        $this->assertNull($attempt->entitlement_usage_id);
        $this->assertNull($attempt->counted_at, 'starting alone never counts');
        $this->assertSame(0, EntitlementUsage::count());
        $this->assertSame(0, $e->fresh()->tests_used);
    }

    // ---- Start mechanics -----------------------------------------------------------------------------------------

    public function test_a_start_creates_the_attempt_for_the_client(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $res = $this->startAttempt($user, key: 'start-key-0001')->assertCreated();
        $res->assertJsonPath('data.status', 'IN_PROGRESS')->assertJsonPath('data.mode', 'PART_TEST')
            ->assertJsonPath('meta.resumed', false)->assertHeader('Cache-Control', 'no-store, private');
        $this->assertNotNull($res->json('data.deadline_at'));
        $attempt = ExamAttempt::firstOrFail();
        $this->assertSame('start-key-0001', $attempt->start_key);
        $this->assertSame(self::CLIENT_A, $attempt->active_client_id);
    }

    public function test_parallel_style_starts_with_different_keys_resume_the_running_attempt(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $a = $this->startAttempt($user, key: 'tab-one-key-1', client: self::CLIENT_A)->assertCreated();
        $b = $this->startAttempt($user, key: 'tab-two-key-2', client: self::CLIENT_B)->assertOk();
        $b->assertJsonPath('meta.resumed', true)->assertJsonPath('data.id', $a->json('data.id'));

        $this->assertSame(1, ExamAttempt::count());
        $this->assertSame(self::CLIENT_B, ExamAttempt::firstOrFail()->active_client_id, 'the latest tab owns the attempt');
    }

    public function test_the_start_key_unique_index_is_the_last_line_of_defence(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $this->startAttempt($user, key: 'unique-key-001')->assertCreated();

        $this->expectException(UniqueConstraintViolationException::class);
        ExamAttempt::factory()->create(['user_id' => $user->id, 'exam_version_id' => $this->version->id, 'start_key' => 'unique-key-001']);
    }

    public function test_the_same_key_can_be_reused_by_another_user_but_not_for_another_exam(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-one');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-two');
        $one = $this->student();
        $two = $this->student();

        $this->startAttempt($one, 'part-one', key: 'shared-key-001')->assertCreated();
        $this->startAttempt($two, 'part-one', key: 'shared-key-001')->assertCreated();
        $this->startAttempt($one, 'part-two', key: 'shared-key-001')->assertStatus(409)->assertJsonPath('reason', 'idempotency_key_reuse');
        $this->assertSame(2, ExamAttempt::count());
    }

    public function test_mode_must_match_the_exam_kind(): void
    {
        $this->makeExam(ExamMode::PRACTICE);
        $user = $this->student();

        $this->startAttempt($user, mode: ExamMode::PART_TEST)->assertStatus(409)->assertJsonPath('reason', 'mode_not_allowed');
        $this->startAttempt($user, mode: ExamMode::FULL_MOCK)->assertStatus(409)->assertJsonPath('reason', 'mode_not_allowed');
        $this->actingAs($user)->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', ['mode' => 'MARATHON', 'client_id' => self::CLIENT_A])
            ->assertStatus(422)->assertJsonValidationErrors('mode');
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_unpublished_archived_or_unsupported_exams_cannot_be_started(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $this->set->update(['status' => 'ARCHIVED']);
        $this->startAttempt($user)->assertNotFound();
        $this->set->update(['status' => 'PUBLISHED', 'skill' => 'WRITING']);
        $this->startAttempt($user)->assertNotFound();
        $this->set->update(['skill' => null]); // only a FULL_MOCK may have no skill
        $this->startAttempt($user)->assertNotFound();
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_start_body_and_idempotency_key_are_validated(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $this->actingAs($user)->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', ['mode' => 'PART_TEST'])
            ->assertStatus(422)->assertJsonValidationErrors('client_id');
        $this->actingAs($user)->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', ['mode' => 'PART_TEST', 'client_id' => 'bad id!!'])
            ->assertStatus(422)->assertJsonValidationErrors('client_id');
        $this->startAttempt($user, key: 'short')->assertStatus(422)->assertJsonValidationErrors('idempotency_key');
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_the_attempt_snapshots_the_config_and_later_edits_do_not_change_it(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['audio' => ['replay' => false], 'timer' => ['seconds' => 1200]]]);
        $user = $this->student();
        $attempt = $this->attemptModel($this->begin($user));

        $this->assertSame(1200, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
        $this->assertSame(1200, $attempt->config_snapshot['timer']['seconds']);

        $this->version->update(['config' => ['PART_TEST' => ['timer' => ['seconds' => 60]]]]);
        $this->assertSame(1200, $attempt->fresh()->config_snapshot['timer']['seconds']);
    }

    public function test_deadline_defaults_to_audio_length_plus_review_time(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['review_seconds' => 120]]], audioMs: 90000);
        $attempt = $this->attemptModel($this->begin($this->student()));

        $this->assertSame(210, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_deadline_falls_back_to_the_configured_listening_time_when_audio_length_is_unknown(): void
    {
        $this->makeExam(ExamMode::PART_TEST, audioMs: null);
        $attempt = $this->attemptModel($this->begin($this->student()));

        $this->assertSame(1800, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    /** Listening + Reading full mock: the fixture's Listening section plus a Reading section without audio. */
    private function makeFullMock(array $config = [], ?int $audioMs = 60000): void
    {
        $this->makeExam(ExamMode::FULL_MOCK, $config, slug: 'full-mock-1', audioMs: $audioMs);
        $this->set->update(['skill' => null]);
        $reading = ExamSection::factory()->create(['exam_version_id' => $this->version->id, 'skill' => Skill::READING, 'position' => 2, 'title' => 'Reading']);
        ExamPart::factory()->create(['exam_section_id' => $reading->id, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => null]);
    }

    public function test_a_full_mock_deadline_adds_the_listening_audio_review_and_the_reading_time(): void
    {
        $this->makeFullMock(['FULL_MOCK' => ['timer' => ['review_seconds' => 120]]]);
        $attempt = $this->attemptModel($this->begin($this->student()));

        $this->assertSame('FULL_MOCK', $attempt->mode->value);
        $this->assertSame(60 + 120 + 3600, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_a_full_mock_with_unknown_audio_length_uses_every_section_default(): void
    {
        $this->makeFullMock(audioMs: null);
        $attempt = $this->attemptModel($this->begin($this->student()));

        $this->assertSame(1800 + 3600, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_admins_get_the_same_free_quota_as_everyone_else(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $admin = User::factory()->admin()->create();
        $this->counted($admin, ExamMode::PART_TEST, 5);

        $this->startAttempt($admin)->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');
    }
}
