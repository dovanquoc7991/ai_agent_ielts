<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\ExamAttempt;
use App\Models\User;

/** ADR-019 (DRAFT): a scheduled exam cannot be STARTED before its release or after its end; resume and replay stay allowed. */
class ExamScheduleGatingTest extends AttemptTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-10 12:00:00');
        $this->makeExam(ExamMode::PART_TEST);
    }

    private function schedule(?string $start, ?string $end): void
    {
        $this->set->update(['scheduled_start_at' => $start, 'scheduled_end_at' => $end]);
    }

    private function restartAttempt(User $user, string $key)
    {
        return $this->actingAs($user)->postJson("/api/v1/exams/{$this->set->slug}/attempts", [
            'mode' => 'PART_TEST', 'client_id' => self::CLIENT_A, 'restart' => true,
        ], ['Idempotency-Key' => $key]);
    }

    public function test_upcoming_exam_cannot_be_started(): void
    {
        $this->schedule('2026-12-10 12:00:01', '2026-12-10 14:00:00');

        $this->startAttempt($this->student(), key: 'key-k-up')->assertForbidden()
            ->assertJsonPath('code', 'forbidden')->assertJsonPath('reason', 'exam_not_open')
            ->assertJsonPath('schedule.state', 'UPCOMING')->assertJsonPath('schedule.starts_at', '2026-12-10T12:00:01+00:00')
            ->assertJsonStructure(['message', 'request_id']);
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_closed_exam_cannot_be_started_and_end_is_exclusive(): void
    {
        $this->schedule('2026-12-09 12:00:00', '2026-12-10 12:00:00'); // ends exactly now

        $this->startAttempt($this->student(), key: 'key-k-closed')->assertForbidden()
            ->assertJsonPath('reason', 'exam_closed')->assertJsonPath('schedule.state', 'CLOSED');
        $this->assertSame(0, ExamAttempt::count());
    }

    public function test_open_window_and_start_boundary_allow_starting(): void
    {
        $user = $this->student();
        $this->schedule('2026-12-10 12:00:00', '2026-12-10 12:00:01'); // opens exactly now
        $this->startAttempt($user, key: 'key-k-open')->assertCreated();
    }

    public function test_only_a_start_or_only_an_end_is_enough(): void
    {
        $user = $this->student();
        $this->schedule('2026-12-11 00:00:00', null);
        $this->startAttempt($user, key: 'key-first-1')->assertForbidden()->assertJsonPath('reason', 'exam_not_open');
        $this->schedule('2026-12-01 00:00:00', null);
        $this->startAttempt($user, key: 'key-first-2')->assertCreated();

        $other = $this->student();
        $this->schedule(null, '2026-12-10 11:00:00');
        $this->startAttempt($other, key: 'key-other-3')->assertForbidden()->assertJsonPath('reason', 'exam_closed');
        $this->schedule(null, '2026-12-10 13:00:00');
        $this->startAttempt($other, key: 'key-other-4')->assertCreated();
    }

    public function test_exam_without_schedule_behaves_as_before(): void
    {
        $this->startAttempt($this->student(), key: 'key-k-plain')->assertCreated();
        $item = $this->actingAs($this->student())->getJson('/api/v1/exams')->json('data.0');
        $this->assertNull($item['schedule']);
        $this->assertTrue($item['access']['allowed']);
    }

    public function test_resume_and_replay_stay_allowed_after_the_window_closes(): void
    {
        $user = $this->student();
        $this->schedule('2026-12-10 11:00:00', '2026-12-10 12:00:10');
        $id = $this->begin($user, 'key-k-first');

        $this->travelTo('2026-12-10 12:00:20'); // closed now, the attempt timer (audio length) is still running
        $this->startAttempt($user, key: 'key-k-other')->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('meta.resumed', true);
        $this->startAttempt($user, key: 'key-k-first')->assertOk()->assertJsonPath('data.id', $id)->assertHeader('Idempotent-Replayed', 'true');
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();
    }

    public function test_restart_counts_as_a_new_start_and_is_refused_without_losing_the_running_attempt(): void
    {
        $user = $this->student();
        $this->schedule('2026-12-10 11:00:00', '2026-12-10 13:00:00');
        $id = $this->begin($user, 'key-k-first');

        $this->schedule('2026-12-10 11:00:00', '2026-12-10 12:00:00'); // closed
        $this->restartAttempt($user, 'key-k-restart')->assertForbidden()->assertJsonPath('reason', 'exam_closed');
        $this->assertSame('IN_PROGRESS', $this->attemptModel($id)->status->value, 'the refused restart rolled back');
        $this->assertSame(1, ExamAttempt::count());

        $this->schedule('2026-12-10 11:00:00', null); // open again
        $this->restartAttempt($user, 'key-k-restart-2')->assertCreated();
    }

    public function test_schedule_check_comes_before_the_quota_check(): void
    {
        $user = User::factory()->create(); // FREE plan: 5 part tests per month
        ExamAttempt::factory()->count(5)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST, 'status' => 'SUBMITTED',
            'started_at' => now()->subDay(), 'counted_at' => now(),
        ]);
        $this->startAttempt($user, key: 'key-k-quota')->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');

        $this->schedule('2026-12-11 00:00:00', null);
        $this->startAttempt($user, key: 'key-k-quota-2')->assertForbidden()->assertJsonPath('reason', 'exam_not_open');
    }

    public function test_catalog_list_and_detail_expose_schedule_and_access(): void
    {
        $user = $this->student();
        $slug = $this->set->slug;

        $this->schedule('2026-12-11 08:00:00', '2026-12-11 10:00:00');
        $item = $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data.0');
        $this->assertSame(['starts_at' => '2026-12-11T08:00:00+00:00', 'ends_at' => '2026-12-11T10:00:00+00:00', 'state' => 'UPCOMING'], $item['schedule']);
        $this->assertSame(['allowed' => false, 'reason' => 'exam_not_open'], $item['access']);
        $detail = $this->getJson("/api/v1/exams/$slug")->assertOk();
        $detail->assertJsonPath('data.schedule.state', 'UPCOMING')->assertJsonPath('data.access', ['allowed' => false, 'reason' => 'exam_not_open']);

        $this->schedule('2026-12-09 08:00:00', null);
        $item = $this->getJson('/api/v1/exams')->json('data.0');
        $this->assertSame(['starts_at' => '2026-12-09T08:00:00+00:00', 'ends_at' => null, 'state' => 'OPEN'], $item['schedule']);
        $this->assertSame(['allowed' => true, 'reason' => null], $item['access']);

        $this->schedule('2026-12-09 08:00:00', '2026-12-10 08:00:00');
        $this->getJson('/api/v1/exams')->assertJsonPath('data.0.schedule.state', 'CLOSED')
            ->assertJsonPath('data.0.access', ['allowed' => false, 'reason' => 'exam_closed']);
        $this->getJson("/api/v1/exams/$slug")->assertJsonPath('data.schedule.state', 'CLOSED');
    }
}
