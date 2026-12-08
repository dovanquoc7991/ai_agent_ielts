<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Enums\PublicationStatus;
use App\Models\AttemptAnswer;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Exams\AttemptContentService;
use App\Services\Exams\ListeningScoringService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

/** Sprint 8 security-review remediation (F1, F3-F7, S3): lapse after start, idle cut-off, republish, poison sweep. */
class AttemptHardeningTest extends AttemptTestCase
{
    private function media(User $user, string $attempt, MediaAsset $asset, string $client = self::CLIENT_A): TestResponse
    {
        return $this->actingAs($user)->postJson("/api/v1/attempts/$attempt/media/{$asset->public_id}/grant", ['client_id' => $client]);
    }

    private function lapse(User $user): void
    {
        UserEntitlement::query()->where('user_id', $user->id)->update(['expires_at' => now()->subMinute()]);
    }

    // ---- F1: entitlement lapse and idle cut-off ----------------------------------------------------------------

    public function test_a_lapsed_user_can_still_resume_play_audio_and_finish_a_running_attempt(): void
    {
        // ADR-018: starting is the only plan check; an unfinished attempt always continues.
        // The version allows replay so the same audio can be fetched across the lapse (every mode defaults to play-once).
        $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['audio' => ['replay' => true]]], slug: 'skill-lapse');
        $user = User::factory()->create();
        $this->grant($user, ['practice'], tier: PlanTier::PLUS);
        $id = $this->begin($user);
        $this->media($user, $id, $this->audio)->assertOk();

        $this->lapse($user);

        $this->media($user, $id, $this->audio)->assertOk();
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $this->assertSame(self::CLIENT_B, $this->attemptModel($id)->active_client_id);
        $this->startAttempt($user, key: 'second-start-1', client: self::CLIENT_A)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->media($user, $id, $this->audio, self::CLIENT_A)->assertOk();

        $this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk();
        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk();
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk()->assertJsonPath('data.score.raw_score', 1);
        $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();
    }

    public function test_a_paid_attempt_keeps_working_after_the_entitlement_lapses(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 3);
        $id = $this->begin($user);

        $this->lapse($user);

        $this->media($user, $id, $this->audio)->assertOk();
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();
    }

    public function test_the_sweep_abandons_idle_attempts_without_a_deadline_and_never_grades_them(): void
    {
        // Only an attempt without a hard deadline can go idle: the version turns the timer off (no mode is untimed by default).
        $skill = $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['timer' => ['scope' => 'none', 'enforced' => false]]], slug: 'untimed-idle');
        $user = User::factory()->create();
        $this->grant($user, ['practice']);
        $idle = $this->begin($user);
        $this->putAnswers($user, $idle, [$this->answer(1, 'nine')])->assertOk();

        $this->travel(8)->days();
        $this->assertSame(0, Artisan::call('attempts:expire'));
        $this->assertStringContainsString('Abandoned idle attempts: 1', Artisan::output());

        $attempt = $this->attemptModel($idle);
        $this->assertSame('ABANDONED', $attempt->status->value);
        $this->assertSame('PENDING', $attempt->result_status->value);
        $this->assertNull($attempt->submitted_at);
        $this->assertSame(0, ScoringRecord::count(), 'an abandoned attempt is not graded');
        $this->assertNull(AttemptAnswer::firstOrFail()->is_correct);

        $this->actingAs($user)->getJson("/api/v1/attempts/$idle/result")->assertNotFound();
        $this->putAnswers($user, $idle, [$this->answer(1, 'x', 2)])->assertStatus(409)->assertJsonPath('reason', 'attempt_closed');
        $this->submitAttempt($user, $idle)->assertStatus(409)->assertJsonPath('reason', 'attempt_closed');
        $this->actingAs($user)->getJson('/api/v1/attempts?status=ABANDONED')->assertOk()->assertJsonPath('data.0.id', $idle)->assertJsonPath('data.0.score', null);
        $this->actingAs($user)->getJson("/api/v1/exams/{$skill->slug}")->assertOk()->assertJsonPath('data.active_attempt_id', null);

        // Idempotent.
        Artisan::call('attempts:expire');
        $this->assertStringContainsString('Abandoned idle attempts: 0', Artisan::output());
    }

    public function test_activity_resets_the_idle_clock_and_deadline_attempts_are_not_abandoned(): void
    {
        $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['timer' => ['scope' => 'none', 'enforced' => false]]], slug: 'untimed-active');
        $user = User::factory()->create();
        $this->grant($user, ['practice']);
        $id = $this->begin($user);

        $this->travel(5)->days();
        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk(); // activity on day 5
        $this->travel(4)->days();                                                // day 9: only 4 days idle
        Artisan::call('attempts:expire');
        $this->assertSame('IN_PROGRESS', $this->attemptModel($id)->status->value);

        config(['exam.attempt.idle_abandon_days' => 0]); // 0 disables the cut-off
        $this->travel(30)->days();
        Artisan::call('attempts:expire');
        $this->assertSame('IN_PROGRESS', $this->attemptModel($id)->status->value);

        // An attempt that has a hard deadline expires (graded), it is never abandoned.
        config(['exam.attempt.idle_abandon_days' => 7]);
        $timed = $this->attemptModel($id)->replicate(['public_id', 'start_key'])->forceFill(['start_key' => 'timed-1', 'deadline_at' => now()->subDay()]);
        $timed->save();
        Artisan::call('attempts:expire');
        $this->assertSame('EXPIRED', $timed->fresh()->status->value);
        $this->assertSame('ABANDONED', $this->attemptModel($id)->status->value, 'the no-deadline one is now past 7 idle days');
    }

    // ---- F3: republish must not create a second attempt ---------------------------------------------------------

    public function test_a_start_after_a_republish_resumes_the_old_version_attempt(): void
    {
        $set = $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student(3);
        $first = $this->startAttempt($user, key: 'republish-1')->assertCreated()->json('data.id');

        $v2 = ExamVersion::factory()->create([
            'exam_set_id' => $set->id, 'version' => 2, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => ['PART_TEST'], 'content_hash' => hash('sha256', 'v2'),
        ]);
        $set->update(['current_version_id' => $v2->id]);

        $res = $this->startAttempt($user, key: 'republish-2', client: self::CLIENT_B)->assertOk();
        $res->assertJsonPath('data.id', $first)->assertJsonPath('meta.resumed', true)->assertJsonPath('data.exam.version', 1);
        $this->assertSame(1, ExamAttempt::count());
        $this->assertSame(0, EntitlementUsage::count());

        // Catalog detail and list point at the running attempt although the current version moved on.
        $this->actingAs($user)->getJson("/api/v1/exams/{$set->slug}")->assertOk()->assertJsonPath('data.active_attempt_id', $first);
        $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->assertJsonPath('data.0.active_attempt_id', $first);

        // Once it ended, the next start uses the current version and is a new attempt.
        $this->submitAttempt($user, $first, ['client_id' => self::CLIENT_B])->assertOk();
        $this->startAttempt($user, key: 'republish-3')->assertCreated()->assertJsonPath('data.exam.version', 2);
        $this->assertSame(2, ExamAttempt::count());
    }

    // ---- F4: one poisoned attempt must not stop the sweep ------------------------------------------------------

    public function test_a_failing_attempt_is_reported_and_the_sweep_continues(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 600]]]);
        $bad = $this->begin($this->student());
        $good = $this->begin($this->student());
        $poisonId = $this->attemptModel($bad)->id;
        $this->travel(700)->seconds();

        Exceptions::fake();
        $this->app->bind(ListeningScoringService::class, fn ($app) => new class($app->make(AttemptContentService::class), $poisonId) extends ListeningScoringService
        {
            public function __construct(AttemptContentService $content, private readonly int $poisonId)
            {
                parent::__construct($content);
            }

            public function grade(ExamAttempt $attempt): array
            {
                if ($attempt->id === $this->poisonId) {
                    throw new \RuntimeException('poisoned row');
                }

                return parent::grade($attempt);
            }
        });

        $this->assertSame(0, Artisan::call('attempts:expire'));
        $out = Artisan::output();
        $this->assertStringContainsString('Expired attempts: 1', $out);
        $this->assertStringContainsString('Failed attempts', $out);
        Exceptions::assertReported(fn (\RuntimeException $e) => $e->getMessage() === 'poisoned row');
        $this->assertSame('EXPIRED', $this->attemptModel($good)->status->value);
        $this->assertSame('IN_PROGRESS', $this->attemptModel($bad)->status->value, 'rolled back, retried by the next run');
        $this->assertSame(1, ScoringRecord::count());

        $this->app->bind(ListeningScoringService::class, fn ($app) => new ListeningScoringService($app->make(AttemptContentService::class)));
        Artisan::call('attempts:expire');
        $this->assertSame('EXPIRED', $this->attemptModel($bad)->status->value);
        $this->assertSame(2, ScoringRecord::count());
    }

    // ---- F5: start cap (ADR-018: every start, whatever the mode) ----------------------------------------------

    public function test_starts_of_every_mode_are_capped_per_user_per_rolling_window(): void
    {
        config(['exam.attempt.start_limit' => 2]);
        $this->makeExam(ExamMode::PART_TEST, slug: 'part-cap');
        $this->makeExam(ExamMode::SKILL_TEST, slug: 'skill-cap');
        $user = $this->student();
        $other = $this->student();

        $id = $this->startAttempt($user, 'part-cap', ExamMode::PART_TEST, key: 'cap-key-0')->assertCreated()->json('data.id'); // a Part Test counts too
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk();
        $id = $this->begin($user, 'cap-key-1');
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk();
        $res = $this->startAttempt($user, 'part-cap', ExamMode::PART_TEST, key: 'cap-key-2')->assertStatus(429);
        $res->assertJsonPath('code', 'rate_limited')->assertJsonPath('reason', 'practice_start_limit');
        $this->assertSame(2, ExamAttempt::where('user_id', $user->id)->count());

        $this->begin($other, 'cap-key-other'); // another user is unaffected
        $this->travel(25)->hours();
        $this->startAttempt($user, key: 'cap-key-4')->assertCreated();
    }

    public function test_resuming_or_replaying_is_not_a_new_start_and_is_not_capped(): void
    {
        config(['exam.attempt.start_limit' => 1]);
        $this->makeExam(ExamMode::SKILL_TEST, slug: 'skill-cap-2');
        $user = User::factory()->create();
        $this->grant($user, ['practice']);
        $id = $this->begin($user, 'resume-cap-1');

        $this->startAttempt($user, key: 'resume-cap-2')->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('meta.resumed', true);
        $this->startAttempt($user, key: 'resume-cap-1')->assertOk()->assertHeader('Idempotent-Replayed', 'true');
    }

    // ---- F6 / F7: batch size and the final submit batch --------------------------------------------------------

    public function test_a_batch_is_limited_to_sixty_answers(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $batch = fn (int $n) => array_map(fn (int $seq) => $this->answer(1, "v$seq", $seq), range(1, $n));

        $this->putAnswers($user, $id, $batch(61))->assertStatus(422)->assertJsonValidationErrors('answers');
        $this->putAnswers($user, $id, $batch(60))->assertOk();
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A, 'answers' => $batch(61)])->assertStatus(422)->assertJsonValidationErrors('answers');
    }

    public function test_autosave_is_limited_to_ninety_requests_a_minute_per_user(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);

        foreach (range(1, 90) as $seq) {
            $this->putAnswers($user, $id, [$this->answer(1, "v$seq", $seq)])->assertOk();
        }
        $this->putAnswers($user, $id, [$this->answer(1, 'v91', 91)])->assertStatus(429)->assertJsonPath('code', 'rate_limited');
    }

    public function test_a_final_answer_batch_needs_the_active_client_id(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk(); // B is active now

        $this->submitAttempt($user, $id, ['answers' => [$this->answer(1, 'nine')]])->assertStatus(422)->assertJsonValidationErrors('client_id');
        $this->submitAttempt($user, $id, ['client_id' => null, 'answers' => [$this->answer(1, 'nine')]])->assertStatus(422)->assertJsonValidationErrors('client_id');
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A, 'answers' => [$this->answer(1, 'nine')]])
            ->assertStatus(409)->assertJsonPath('reason', 'attempt_taken_over');
        $this->assertSame('IN_PROGRESS', $this->attemptModel($id)->status->value);
        $this->assertSame(0, AttemptAnswer::count(), 'a stale tab cannot slip answers in through submit');

        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_B, 'answers' => [$this->answer(1, 'nine')]])
            ->assertOk()->assertJsonPath('data.score.raw_score', 1);
    }

    public function test_a_plain_submit_still_works_without_a_client_id(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $this->submitAttempt($user, $this->begin($user))->assertOk();
    }

    // ---- S3: audio of a group-level passage ---------------------------------------------------------------------

    public function test_audio_of_a_group_level_passage_can_be_granted_but_foreign_audio_cannot(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $groupAudio = MediaAsset::factory()->create(['duration_ms' => 30000]);
        Storage::disk('local')->put($groupAudio->path, 'AAAA');
        $passage = Passage::factory()->listening()->create(['audio_asset_id' => $groupAudio->id, 'frozen_at' => now()]);
        QuestionGroup::query()->whereKey($this->questions[1]->question_group_id)->update(['passage_id' => $passage->id]);
        $unrelated = MediaAsset::factory()->create();

        $user = $this->student();
        $id = $this->begin($user);

        $res = $this->media($user, $id, $groupAudio)->assertOk();
        $this->assertEqualsWithDelta(now()->addSeconds(30 + 60)->timestamp, strtotime($res->json('data.expires_at')), 3);
        $this->media($user, $id, $unrelated)->assertNotFound();
    }
}
