<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\User;
use App\Services\Entitlements\EntitlementDeniedException;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Database\UniqueConstraintViolationException;

/** Attempt start with entitlement (EN-01..EN-05, acceptance 1 and 2). */
class AttemptStartEntitlementTest extends AttemptTestCase
{
    public function test_part_test_with_a_covering_entitlement_creates_the_attempt_and_consumes_exactly_once(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $e = $this->grant($user, ['listening'], 3);

        $res = $this->startAttempt($user, key: 'start-key-0001')->assertCreated();
        $res->assertJsonPath('data.status', 'IN_PROGRESS')->assertJsonPath('data.mode', 'PART_TEST')
            ->assertJsonPath('meta.resumed', false)->assertHeader('Cache-Control', 'no-store, private');
        $this->assertNotNull($res->json('data.deadline_at'));

        $this->assertSame(1, $this->used($user));
        $attempt = ExamAttempt::firstOrFail();
        $usage = EntitlementUsage::firstOrFail();
        $this->assertSame('attempt:'.$attempt->public_id, $usage->idempotency_key);
        $this->assertSame('exam_attempt', $usage->reference_type);
        $this->assertSame($attempt->id, $usage->reference_id);
        $this->assertSame('TEST_CONSUMED', $usage->usage_type);
        $this->assertSame($e->id, $attempt->entitlement_id);
        $this->assertSame($usage->id, $attempt->entitlement_usage_id);
        $this->assertSame('start-key-0001', $attempt->start_key);
        $this->assertSame(self::CLIENT_A, $attempt->active_client_id);
    }

    public function test_user_without_any_entitlement_gets_403_entitlement_required_and_nothing_is_created(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();

        $res = $this->startAttempt($user)->assertForbidden();
        $res->assertJsonPath('code', 'forbidden')->assertJsonPath('reason', 'entitlement_required')
            ->assertJsonPath('links.packages', '/packages')->assertJsonStructure(['message', 'request_id']);
        $this->assertSame(0, ExamAttempt::count());
        $this->assertSame(0, EntitlementUsage::count());
    }

    public function test_entitlement_for_another_feature_does_not_cover_the_exam(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['reading'], 3);

        $this->startAttempt($user)->assertForbidden()->assertJsonPath('reason', 'entitlement_required');
        $this->assertSame(0, ExamAttempt::count());
        $this->assertSame(0, $this->used($user));
    }

    public function test_exhausted_credits_deny_a_part_test_and_leave_no_attempt_row(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 1);
        $this->startAttempt($user)->assertCreated();
        $this->submitAttempt($user, ExamAttempt::firstOrFail()->public_id)->assertOk();

        $this->startAttempt($user)->assertForbidden()->assertJsonPath('reason', 'entitlement_required');
        $this->assertSame(1, ExamAttempt::count(), 'the denied start rolled its attempt back');
        $this->assertSame(1, $this->used($user));
    }

    public function test_practice_cost_zero_is_a_gate_only_and_consumes_nothing(): void
    {
        $this->makeExam(ExamMode::PRACTICE);
        $user = User::factory()->create();
        $this->grant($user, ['practice'], 2);

        $this->startAttempt($user)->assertCreated()->assertJsonPath('data.mode', 'PRACTICE')->assertJsonPath('data.deadline_at', null);
        $this->assertSame(0, $this->used($user));
        $this->assertSame(0, EntitlementUsage::count());
        $this->assertNull(ExamAttempt::firstOrFail()->entitlement_usage_id);
    }

    public function test_practice_is_still_gated_without_a_covering_entitlement(): void
    {
        $this->makeExam(ExamMode::PRACTICE);
        $user = User::factory()->create();
        $this->grant($user, ['reading'], 2);

        $this->startAttempt($user)->assertForbidden()->assertJsonPath('reason', 'entitlement_required');
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_entitlement_without_feature_rows_or_with_star_covers_both_modes(): void
    {
        $this->makeExam(ExamMode::PRACTICE, slug: 'practice-1');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-1');
        $open = User::factory()->create();
        $this->grant($open, [], 5);
        $star = User::factory()->create();
        $this->grant($star, ['*'], 5);

        foreach ([$open, $star] as $user) {
            $this->startAttempt($user, 'practice-1', ExamMode::PRACTICE)->assertCreated();
            $this->startAttempt($user, 'part-1', ExamMode::PART_TEST)->assertCreated();
            $this->assertSame(1, $this->used($user));
        }
    }

    public function test_unlimited_entitlement_is_accepted_and_counts_usage(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], unlimited: true);

        $this->startAttempt($user)->assertCreated();
        $this->assertSame(1, EntitlementUsage::count());
    }

    public function test_configured_cost_is_taken_from_the_version_config(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['entitlement' => ['cost' => 2]]]);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 3);

        $this->startAttempt($user)->assertCreated();
        $this->assertSame(2, $this->used($user));
        $this->assertSame(2, EntitlementUsage::firstOrFail()->quantity);
    }

    public function test_same_start_key_twice_replays_and_consumes_once(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $first = $this->startAttempt($user, key: 'double-click-1')->assertCreated();
        $second = $this->startAttempt($user, key: 'double-click-1')->assertOk();
        $second->assertHeader('Idempotent-Replayed', 'true')->assertJsonPath('data.id', $first->json('data.id'));

        $this->assertSame(1, ExamAttempt::count());
        $this->assertSame(1, $this->used($user));
        $this->assertSame(1, EntitlementUsage::count());
    }

    public function test_parallel_style_starts_with_different_keys_resume_the_running_attempt_and_consume_once(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $a = $this->startAttempt($user, key: 'tab-one-key-1', client: self::CLIENT_A)->assertCreated();
        $b = $this->startAttempt($user, key: 'tab-two-key-2', client: self::CLIENT_B)->assertOk();
        $b->assertJsonPath('meta.resumed', true)->assertJsonPath('data.id', $a->json('data.id'));

        $this->assertSame(1, ExamAttempt::count());
        $this->assertSame(1, $this->used($user));
        $this->assertSame(self::CLIENT_B, ExamAttempt::firstOrFail()->active_client_id, 'the latest tab owns the attempt');
    }

    public function test_the_start_key_unique_index_is_the_last_line_of_defence_against_a_double_charge(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $this->startAttempt($user, key: 'unique-key-001')->assertCreated();

        // A twin that bypassed every lookup would hit unique(user_id, start_key): nothing is inserted twice.
        $this->expectException(UniqueConstraintViolationException::class);
        ExamAttempt::factory()->create(['user_id' => $user->id, 'exam_version_id' => $this->version->id, 'start_key' => 'unique-key-001']);
    }

    public function test_the_same_key_can_be_reused_by_another_user_without_collision(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $one = $this->student();
        $two = $this->student();

        $this->startAttempt($one, key: 'shared-key-001')->assertCreated();
        $this->startAttempt($two, key: 'shared-key-001')->assertCreated();
        $this->assertSame(2, ExamAttempt::count());
        $this->assertSame(1, $this->used($one));
        $this->assertSame(1, $this->used($two));
    }

    public function test_a_start_key_reused_for_a_different_exam_is_a_conflict_and_charges_nothing(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-one');
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-two');
        $user = $this->student();

        $this->startAttempt($user, 'part-one', key: 'reused-key-01')->assertCreated();
        $res = $this->startAttempt($user, 'part-two', key: 'reused-key-01')->assertStatus(409);
        $res->assertJsonPath('reason', 'idempotency_key_reuse');
        $this->assertSame(1, $this->used($user));
    }

    public function test_resume_never_consumes_even_when_the_last_credit_was_used_by_the_start(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 1);

        $id = $this->begin($user, 'only-credit-1');
        $this->assertSame(1, $this->used($user));

        // With no credit left, resume, show and a new start of the running attempt all still work and charge nothing.
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk();
        $this->startAttempt($user, key: 'another-key-02', client: self::CLIENT_B)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->assertSame(1, $this->used($user));
        $this->assertSame(1, EntitlementUsage::count());
    }

    public function test_a_finished_attempt_allows_a_retake_which_charges_again(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $first = $this->begin($user, 'retake-key-01');
        $this->submitAttempt($user, $first)->assertOk();
        $second = $this->begin($user, 'retake-key-02');

        $this->assertNotSame($first, $second);
        $this->assertSame(2, $this->used($user));
    }

    public function test_a_denial_raised_after_the_attempt_insert_rolls_the_attempt_back(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 5);

        // The attempt row is inserted first and consume() then loses the race for the last credit (paid, then the trial fallback).
        $this->partialMock(EntitlementService::class, fn ($mock) => $mock->shouldReceive('consume')->twice()->andThrow(new EntitlementDeniedException));
        $this->startAttempt($user)->assertForbidden()->assertJsonPath('reason', 'entitlement_required');

        $this->assertSame(0, ExamAttempt::count(), 'the inserted attempt was rolled back with the transaction');
        $this->assertSame(0, EntitlementUsage::count());
        $this->assertSame(0, $this->used($user));
    }

    public function test_mode_must_match_the_exam_kind(): void
    {
        $this->makeExam(ExamMode::PRACTICE);
        $user = $this->student();

        $this->startAttempt($user, mode: ExamMode::PART_TEST)->assertStatus(409)->assertJsonPath('reason', 'mode_not_allowed');
        $this->actingAs($user)->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', ['mode' => 'FULL_MOCK', 'client_id' => self::CLIENT_A])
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
        $id = $this->begin($user);
        $attempt = $this->attemptModel($id);

        $this->assertSame(1200, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
        $this->assertSame(1200, $attempt->config_snapshot['timer']['seconds']);
        $this->assertSame(1, $attempt->config_snapshot['entitlement']['cost']);

        $this->version->update(['config' => ['PART_TEST' => ['timer' => ['seconds' => 60]]]]);
        $this->assertSame(1200, $attempt->fresh()->config_snapshot['timer']['seconds']);
    }

    public function test_deadline_defaults_to_audio_length_plus_review_time(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['review_seconds' => 120]]], audioMs: 90000);
        $id = $this->begin($this->student());
        $attempt = $this->attemptModel($id);

        $this->assertSame(210, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_deadline_falls_back_to_the_configured_listening_time_when_audio_length_is_unknown(): void
    {
        $this->makeExam(ExamMode::PART_TEST, audioMs: null);
        $id = $this->begin($this->student());
        $attempt = $this->attemptModel($id);

        $this->assertSame(1800, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_admins_without_an_entitlement_are_denied_like_everyone_else(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $admin = User::factory()->admin()->create();

        $this->startAttempt($admin)->assertForbidden()->assertJsonPath('reason', 'entitlement_required');
    }
}
