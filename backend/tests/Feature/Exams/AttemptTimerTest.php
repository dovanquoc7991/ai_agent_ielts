<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;

/** Server-validated timer: deadline, grace, lazy expiry on any access, the attempts:expire sweep (section 6). */
class AttemptTimerTest extends AttemptTestCase
{
    private User $user;

    private string $id;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 600]]]);
        $this->user = $this->student();
        $this->id = $this->begin($this->user);
    }

    public function test_every_response_carries_the_server_clock_and_the_deadline(): void
    {
        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/{$this->id}")->assertOk();
        $attempt = $this->attemptModel($this->id);

        $this->assertSame($attempt->deadline_at->toIso8601String(), $res->json('data.deadline_at'));
        $this->assertEqualsWithDelta(600, $attempt->started_at->diffInSeconds($attempt->deadline_at), 1);
        $this->assertEqualsWithDelta(now()->timestamp, strtotime($res->json('data.server_now')), 5);
    }

    public function test_writes_are_accepted_inside_the_grace_window_after_the_deadline(): void
    {
        $this->travel(600 + 5)->seconds(); // 5 s late, grace is 10 s
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'in flight')])->assertOk();
        $this->assertSame('IN_PROGRESS', $this->attemptModel($this->id)->status->value, 'still running inside the grace window');
    }

    public function test_a_write_after_deadline_plus_grace_is_rejected_the_attempt_expires_and_saved_answers_are_graded(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine'), $this->answer(2, 'mondays')])->assertOk();

        $this->travel(600 + 11)->seconds();
        $res = $this->putAnswers($this->user, $this->id, [$this->answer(3, 'green', 1)]);
        $res->assertStatus(409)->assertJsonPath('reason', 'attempt_expired');

        $attempt = $this->attemptModel($this->id);
        $this->assertSame('EXPIRED', $attempt->status->value);
        $this->assertNotNull($attempt->expired_at);
        $this->assertNull($attempt->submitted_at);
        $this->assertSame('COMPLETE', $attempt->result_status->value);
        $this->assertNull(AttemptAnswer::where('question_id', $this->questions[3]->id)->whereNotNull('answered_at')->first(), 'the late answer was not saved');

        $record = ScoringRecord::firstOrFail();
        $this->assertSame(2.0, (float) $record->raw_score);
        $this->assertSame(11, $record->raw_max);
        $this->assertSame('AUTO', $record->source->value);
    }

    public function test_the_attempt_expires_lazily_on_a_read_without_any_sweep(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine')])->assertOk();
        $this->travel(700)->seconds();

        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/{$this->id}")->assertOk();
        $res->assertJsonPath('data.status', 'EXPIRED')->assertJsonPath('data.content', null);
        $this->assertNotNull($res->json('data.expired_at'));
        $this->assertSame(1, ScoringRecord::count());

        // The result is available without any submit, and the second read does not grade again.
        $this->actingAs($this->user)->getJson("/api/v1/attempts/{$this->id}/result")->assertOk()
            ->assertJsonPath('data.attempt.status', 'EXPIRED')->assertJsonPath('data.score.raw_score', 1);
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_resume_on_an_overdue_attempt_returns_the_expired_state_and_claims_nothing(): void
    {
        $this->travel(700)->seconds();
        $res = $this->actingAs($this->user)->postJson("/api/v1/attempts/{$this->id}/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $res->assertJsonPath('data.status', 'EXPIRED');
        $this->assertSame(self::CLIENT_A, $this->attemptModel($this->id)->active_client_id);
    }

    public function test_the_scheduled_command_expires_overdue_attempts_only_after_the_grace(): void
    {
        $other = $this->student();
        $otherId = $this->begin($other);
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine')])->assertOk();

        $this->travel(600 + 5)->seconds(); // inside grace: untouched
        Artisan::call('attempts:expire');
        $this->assertSame('IN_PROGRESS', $this->attemptModel($this->id)->status->value);

        $this->travel(20)->seconds();
        $this->assertSame(0, Artisan::call('attempts:expire'));
        $this->assertStringContainsString('Expired attempts: 2', Artisan::output());
        $this->assertSame('EXPIRED', $this->attemptModel($this->id)->status->value);
        $this->assertSame('EXPIRED', $this->attemptModel($otherId)->status->value);
        $this->assertSame(2, ScoringRecord::count());

        // Idempotent: a second run finds nothing and writes no second record.
        Artisan::call('attempts:expire');
        $this->assertStringContainsString('Expired attempts: 0', Artisan::output());
        $this->assertSame(2, ScoringRecord::count());
    }

    public function test_the_command_skips_attempts_without_a_hard_deadline_and_finished_ones(): void
    {
        // No mode is untimed by default: the version makes this Skill Test's timer advisory.
        $skill = $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['timer' => ['scope' => 'none', 'enforced' => false]]], slug: 'skill-advisory');
        $u = User::factory()->create();
        $this->grant($u, ['practice']);
        $advisory = $this->startAttempt($u, $skill->slug, ExamMode::SKILL_TEST)->assertCreated()->json('data.id');
        $this->submitAttempt($this->user, $this->id)->assertOk();

        $this->travel(3)->days(); // under the idle cut-off (7 days): see AttemptHardeningTest for the abandon rule
        Artisan::call('attempts:expire');
        $this->assertStringContainsString('Expired attempts: 0', Artisan::output());
        $this->assertSame('IN_PROGRESS', $this->attemptModel($advisory)->status->value);
        $this->assertSame('SUBMITTED', $this->attemptModel($this->id)->status->value);
    }

    public function test_the_command_is_registered_in_the_scheduler_every_minute(): void
    {
        $events = collect(app(Schedule::class)->events())
            ->filter(fn ($e) => str_contains($e->command, 'attempts:expire'));
        $this->assertCount(1, $events);
        $this->assertSame('* * * * *', $events->first()->expression);
        $this->assertTrue($events->first()->withoutOverlapping);
    }

    public function test_submit_racing_the_sweep_ends_the_attempt_once(): void
    {
        $this->travel(700)->seconds();
        // The sweep got there first; the late plain submit replays the EXPIRED result instead of grading again.
        Artisan::call('attempts:expire');
        $res = $this->submitAttempt($this->user, $this->id)->assertOk();
        $res->assertHeader('Idempotent-Replayed', 'true')->assertJsonPath('data.attempt.status', 'EXPIRED');
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_a_late_submit_carrying_answers_is_refused_and_the_answers_are_not_applied(): void
    {
        $this->travel(700)->seconds();
        $this->submitAttempt($this->user, $this->id, ['client_id' => self::CLIENT_A, 'answers' => [$this->answer(1, 'nine')]])
            ->assertStatus(409)->assertJsonPath('reason', 'attempt_expired');

        $this->assertSame(0, AttemptAnswer::whereNotNull('answered_at')->count());
        $this->assertSame('EXPIRED', $this->attemptModel($this->id)->status->value, 'the expiry itself was committed');
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_a_new_start_after_an_unswept_expiry_creates_a_fresh_attempt(): void
    {
        $this->travel(700)->seconds();
        $new = $this->begin($this->user, 'after-expiry-1');

        $this->assertNotSame($this->id, $new);
        $this->assertSame('EXPIRED', $this->attemptModel($this->id)->status->value);
        $this->assertSame(2, ExamAttempt::count());
    }

    public function test_grace_comes_from_the_attempt_snapshot(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 600], 'autosave' => ['grace_seconds' => 60]]], slug: 'long-grace');
        $u = $this->student();
        $id = $this->startAttempt($u, 'long-grace')->assertCreated()->json('data.id');

        $this->travel(630)->seconds();
        $this->putAnswers($u, $id, [$this->answer(1, 'nine')])->assertOk();
        $this->travel(40)->seconds();
        $this->putAnswers($u, $id, [$this->answer(1, 'nine', 2)])->assertStatus(409)->assertJsonPath('reason', 'attempt_expired');
    }
}
