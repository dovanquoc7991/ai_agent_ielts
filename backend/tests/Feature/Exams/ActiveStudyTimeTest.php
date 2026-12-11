<?php

namespace Tests\Feature\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Models\ExamAttempt;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Active study time: heartbeat, the shared gap rule, and the progress summary reading active_seconds. */
class ActiveStudyTimeTest extends AttemptTestCase
{
    private User $user;

    private string $id;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 7200]]]);
        $this->user = $this->student();
        $this->id = $this->begin($this->user);
    }

    private function beat(?User $user = null, ?string $id = null)
    {
        return $this->actingAs($user ?? $this->user)->postJson('/api/v1/attempts/'.($id ?? $this->id).'/heartbeat');
    }

    private function websiteBeat(bool $active = true)
    {
        return $this->actingAs($this->user)->postJson('/api/v1/progress/heartbeat', ['active' => $active]);
    }

    private function active(): int
    {
        return $this->attemptModel($this->id)->active_seconds;
    }

    public function test_start_marks_the_attempt_tracked_with_zero_seconds(): void
    {
        $a = $this->attemptModel($this->id);
        $this->assertTrue($a->active_seconds_tracked);
        $this->assertSame(0, $a->active_seconds);
    }

    public function test_a_heartbeat_within_the_gap_adds_the_elapsed_time(): void
    {
        $this->travel(60)->seconds();
        $this->beat()->assertNoContent();
        $this->assertSame(60, $this->active());
        $this->travel(90)->seconds(); // exactly the cap still counts
        $this->beat()->assertNoContent();
        $this->assertSame(150, $this->active());
    }

    public function test_a_heartbeat_after_a_gap_above_the_cap_adds_nothing_but_resets_the_clock(): void
    {
        $this->travel(91)->seconds();
        $this->beat()->assertNoContent();
        $this->assertSame(0, $this->active());
        $this->travel(30)->seconds();
        $this->beat();
        $this->assertSame(30, $this->active());
    }

    public function test_heartbeat_rejects_closed_and_foreign_attempts(): void
    {
        $this->beat($this->student())->assertNotFound();
        $this->submitAttempt($this->user, $this->id)->assertOk();
        $this->beat()->assertStatus(409)->assertJsonPath('reason', 'attempt_closed');
    }

    public function test_study_seconds_count_only_active_segments(): void
    {
        $this->travel(60)->seconds();
        $this->beat()->assertNoContent();            // +60
        $this->travel(600)->seconds();               // 10 minutes away
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine')])->assertOk(); // +0
        $this->travel(20)->seconds();
        $this->submitAttempt($this->user, $this->id)->assertOk();                          // +20

        $this->assertSame(80, $this->active());
        $d = $this->actingAs($this->user)->getJson('/api/v1/progress/summary?range=all')->assertOk()->json('data');
        $this->assertSame(80, $d['study']['total_seconds']);
    }

    public function test_resume_after_browsing_adds_nothing(): void
    {
        $this->travel(300)->seconds();
        $this->actingAs($this->user)->postJson("/api/v1/attempts/{$this->id}/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $this->assertSame(0, $this->active());
    }

    public function test_an_in_progress_tracked_attempt_reports_its_active_seconds_so_far(): void
    {
        $this->travel(45)->seconds();
        $this->beat();
        $d = $this->actingAs($this->user)->getJson('/api/v1/progress/summary?range=all')->assertOk()->json('data');
        $this->assertSame(45, $d['study']['total_seconds']);
    }

    public function test_a_legacy_untracked_attempt_keeps_the_wall_clock_estimate(): void
    {
        $other = $this->student();
        ExamAttempt::factory()->create([
            'user_id' => $other->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST,
            'status' => AttemptStatus::SUBMITTED, 'result_status' => ResultStatus::COMPLETE,
            'started_at' => now()->subMinutes(30), 'submitted_at' => now()->subMinutes(10), 'last_activity_at' => now()->subMinutes(10),
        ]);
        $d = $this->actingAs($other)->getJson('/api/v1/progress/summary?range=all')->assertOk()->json('data');
        $this->assertSame(1200, $d['study']['total_seconds']);
    }

    public function test_visible_website_heartbeats_count_and_hidden_periods_pause_study_time(): void
    {
        $this->websiteBeat()->assertNoContent(); // establish the visible session
        $this->travel(30)->seconds();
        $this->websiteBeat()->assertNoContent();
        $this->travel(20)->seconds();
        $this->websiteBeat(false)->assertNoContent(); // flush the visible segment and pause

        $this->travel(300)->seconds();
        $this->websiteBeat()->assertNoContent(); // resume without counting the hidden gap
        $this->travel(15)->seconds();
        $this->websiteBeat()->assertNoContent();

        $this->assertSame(65, (int) DB::table('daily_activity')->where('user_id', $this->user->id)->value('study_seconds'));
        $summary = $this->actingAs($this->user)->getJson('/api/v1/progress/summary?range=all')->assertOk()->json('data');
        $this->assertSame(65, $summary['study']['total_seconds']);
    }

    public function test_visible_website_time_is_split_at_the_local_day_boundary(): void
    {
        $this->travelTo(now()->setTimezone('UTC')->setTime(16, 59, 50));
        $this->websiteBeat()->assertNoContent();
        $this->travel(20)->seconds();
        $this->websiteBeat()->assertNoContent();

        $this->assertSame(10, (int) DB::table('daily_activity')->where('user_id', $this->user->id)
            ->where('day_key', '2026-12-10')->value('study_seconds'));
        $this->assertSame(10, (int) DB::table('daily_activity')->where('user_id', $this->user->id)
            ->where('day_key', '2026-12-11')->value('study_seconds'));
    }

    public function test_website_heartbeat_requires_an_active_flag(): void
    {
        $this->actingAs($this->user)->postJson('/api/v1/progress/heartbeat')->assertUnprocessable()
            ->assertJsonValidationErrors('active');
    }
}
