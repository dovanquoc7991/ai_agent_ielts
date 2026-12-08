<?php

namespace Tests\Feature\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Enums\Skill;
use App\Models\ExamAttempt;
use App\Models\ExamVersion;
use App\Models\ScoringRecord;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * GET /api/v1/progress/summary (ADR-018). "Now" is Thursday 2026-12-10 12:00 UTC = 19:00 in Vietnam (+07:00), so the
 * current week starts Monday 2026-12-07 00:00 +07:00 (2026-12-06 17:00 UTC).
 */
class ProgressSummaryTest extends AttemptTestCase
{
    private User $user;

    private ExamVersion $listeningVersion;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-12-10 12:00:00', 'UTC'));
        $this->makeExam(ExamMode::PART_TEST);
        $this->listeningVersion = $this->version;
        $this->user = User::factory()->create();
    }

    /** An attempt started at $startedUtc; with $raw it is SUBMITTED $minutes later and scored. */
    private function attempt(string $startedUtc, ?float $raw = null, int $max = 40, ?float $band = null, int $minutes = 30, ?User $user = null,
        AttemptStatus $status = AttemptStatus::SUBMITTED, ?int $deadlineMinutes = null, Skill $skill = Skill::LISTENING): ExamAttempt
    {
        $started = Carbon::parse($startedUtc, 'UTC');
        $ended = $status->hasResult() ? $started->copy()->addMinutes($minutes) : null;
        $attempt = ExamAttempt::factory()->create([
            'user_id' => ($user ?? $this->user)->id, 'exam_version_id' => $this->listeningVersion->id, 'mode' => ExamMode::PART_TEST,
            'status' => $status, 'result_status' => $status->hasResult() ? ResultStatus::COMPLETE : ResultStatus::PENDING,
            'started_at' => $started, 'last_activity_at' => $started->copy()->addMinutes($minutes),
            'submitted_at' => $status === AttemptStatus::SUBMITTED ? $ended : null,
            'expired_at' => $status === AttemptStatus::EXPIRED ? $ended : null,
            'deadline_at' => $deadlineMinutes !== null ? $started->copy()->addMinutes($deadlineMinutes) : null,
        ]);
        if ($raw !== null) {
            $this->record($attempt, $skill, $raw, $max, $band);
        }

        return $attempt;
    }

    private function record(ExamAttempt $attempt, Skill $skill, float $raw, int $max, ?float $band, string $status = 'VERIFIED'): ScoringRecord
    {
        return ScoringRecord::create([
            'exam_attempt_id' => $attempt->id, 'skill' => $skill, 'scope' => 'SKILL', 'source' => 'AUTO', 'status' => $status,
            'raw_score' => $raw, 'raw_max' => $max, 'band' => $band, 'evaluated_at' => $attempt->started_at,
        ]);
    }

    private function summary(string $query = '', ?User $as = null): array
    {
        return $this->actingAs($as ?? $this->user)->getJson('/api/v1/progress/summary'.$query)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')->json('data');
    }

    public function test_an_empty_user_gets_zeros_and_nulls(): void
    {
        $d = $this->summary();
        $this->assertSame('month', $d['range']);
        $this->assertSame('Asia/Ho_Chi_Minh', $d['timezone']);
        $this->assertSame('2026-11-11T00:00:00+07:00', $d['from']);
        $this->assertSame('2026-12-10T19:00:00+07:00', $d['to']);
        $this->assertSame(['count' => 0, 'previous' => 0], $d['tests_taken']);
        $this->assertNull($d['latest_band']);
        $this->assertSame(['LISTENING', 'READING', 'WRITING', 'SPEAKING'], array_column($d['skills'], 'skill'));
        foreach ($d['skills'] as $skill) {
            $this->assertSame(['attempts' => 0, 'latest_band' => null, 'average_band' => null, 'average_accuracy' => null, 'trend' => []], array_diff_key($skill, ['skill' => 1]));
        }
        $this->assertSame(0, $d['study']['total_seconds']);
        $this->assertSame(['current' => 0, 'longest' => 0, 'freezes_available' => 0], $d['study']['streak']);
        $this->assertCount(30, $d['study']['by_day']);
        $this->assertSame(['date' => '2026-11-11', 'seconds' => 0, 'attempts' => 0], $d['study']['by_day'][0]);
        $this->assertSame('2026-12-10', $d['study']['by_day'][29]['date']);
        $this->assertSame([], $d['history']);

        $all = $this->summary('?range=all');
        $this->assertNull($all['from']);
        $this->assertNull($all['tests_taken']['previous']);
        $this->assertCount(365, $all['study']['by_day']);
    }

    public function test_range_is_validated_and_auth_is_required(): void
    {
        $this->actingAs($this->user)->getJson('/api/v1/progress/summary?range=year')->assertStatus(422)->assertJsonValidationErrors('range');
        auth()->forgetGuards();
        $this->getJson('/api/v1/progress/summary')->assertUnauthorized();
    }

    public function test_only_own_non_voided_attempts_count(): void
    {
        $this->attempt('2026-12-09 03:00:00', 30, band: 7.0);
        $this->attempt('2026-12-09 04:00:00', 40, band: 9.0, user: User::factory()->create());
        $voided = $this->attempt('2026-12-09 05:00:00', status: AttemptStatus::VOIDED);
        $this->record($voided, Skill::LISTENING, 40, 40, 9.0);

        $d = $this->summary();
        $this->assertSame(1, $d['tests_taken']['count']);
        $this->assertSame(7, $d['latest_band']['band']); // JSON: whole bands decode as int
        $this->assertCount(1, $d['history']);
        $this->assertSame(1800, $d['study']['total_seconds']);
        $this->assertSame(1, $d['skills'][0]['attempts']);
    }

    public function test_ranges_and_previous_periods(): void
    {
        $this->attempt('2026-12-07 01:00:00', 20, band: 5.5);  // this week (Mon 08:00 +07)
        $this->attempt('2026-12-06 16:30:00', 24, band: 6.0);  // Sun 23:30 +07: last week, still this month
        $this->attempt('2026-11-20 03:00:00', 28, band: 6.5);  // month
        $this->attempt('2026-11-01 03:00:00', 30, band: 7.0);  // previous month window, inside quarter
        $this->attempt('2026-06-01 03:00:00', 32, band: 7.5);  // only "all"
        $this->attempt('2026-12-08 03:00:00', status: AttemptStatus::IN_PROGRESS); // started, not a test taken

        $week = $this->summary('?range=week');
        $this->assertSame('2026-12-07T00:00:00+07:00', $week['from']);
        $this->assertSame(['count' => 1, 'previous' => 1], $week['tests_taken']);
        $this->assertSame(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'], array_column($week['study']['by_day'], 'date'));
        $this->assertCount(2, $week['history']);

        $month = $this->summary('?range=month');
        $this->assertSame(['count' => 3, 'previous' => 1], $month['tests_taken']);
        $quarter = $this->summary('?range=quarter');
        $this->assertSame('2026-09-12T00:00:00+07:00', $quarter['from']);
        $this->assertSame(['count' => 4, 'previous' => 0], $quarter['tests_taken']);
        $this->assertCount(90, $quarter['study']['by_day']);
        $all = $this->summary('?range=all');
        $this->assertSame(['count' => 5, 'previous' => null], $all['tests_taken']);
        $this->assertCount(6, $all['history']);
        $this->assertCount(365, $all['study']['by_day']);
        $this->assertSame('2025-12-11', $all['study']['by_day'][0]['date']);
    }

    public function test_days_are_local_dates_in_vietnam_time(): void
    {
        $this->attempt('2026-12-08 16:30:00', 30, band: 7.0); // 23:30 +07 on Dec 8
        $this->attempt('2026-12-08 17:30:00', 20, band: 5.5); // 00:30 +07 on Dec 9

        $d = $this->summary('?range=week');
        $byDay = collect($d['study']['by_day'])->keyBy('date');
        $this->assertSame(['date' => '2026-12-08', 'seconds' => 1800, 'attempts' => 1], $byDay['2026-12-08']);
        $this->assertSame(['date' => '2026-12-09', 'seconds' => 1800, 'attempts' => 1], $byDay['2026-12-09']);
        $this->assertSame([
            ['date' => '2026-12-08', 'band' => 7, 'accuracy' => 0.75],
            ['date' => '2026-12-09', 'band' => 5.5, 'accuracy' => 0.5],
        ], $d['skills'][0]['trend']);
        $this->assertSame(0.625, $d['skills'][0]['average_accuracy']);
        $this->assertSame(5.5, $d['skills'][0]['latest_band']);
        $this->assertSame(6.3, $d['skills'][0]['average_band']); // mean of 7 and 5.5, one decimal (6.25 rounds half up)
        $this->assertSame(['band' => 5.5, 'skill' => 'LISTENING', 'at' => '2026-12-08T18:00:00+00:00', 'previous' => 7], $d['latest_band']);
    }

    /** @param list<string> $days local dates with a met vocabulary daily goal */
    private function vocabDays(array $days, bool $goalMet = true): void
    {
        foreach ($days as $d) {
            DB::table('daily_activity')->insert(['user_id' => $this->user->id, 'day_key' => $d, 'goal_met' => $goalMet, 'reviews' => 5]);
        }
    }

    public function test_vocabulary_goal_days_alone_make_a_streak_and_unmet_days_do_not(): void
    {
        $this->vocabDays(['2026-12-08', '2026-12-09', '2026-12-10']);
        $this->vocabDays(['2026-12-05', '2026-12-06', '2026-12-07'], false);
        $this->assertSame(['current' => 3, 'longest' => 3, 'freezes_available' => 0], $this->summary()['study']['streak']);
    }

    public function test_exam_and_vocabulary_days_share_one_streak_across_the_local_day_boundary(): void
    {
        $this->attempt('2026-12-09 03:00:00', 10); // 10:00 on Dec 9 local
        $this->attempt('2026-12-09 17:30:00', 10); // 00:30 on Dec 10 local = today, not Dec 9
        $this->vocabDays(['2026-12-08', '2026-12-09']); // Dec 9 has both sources: counted once
        $this->assertSame(['current' => 3, 'longest' => 3, 'freezes_available' => 0], $this->summary()['study']['streak']);
    }

    public function test_a_freeze_earned_by_mixed_days_bridges_one_missed_day(): void
    {
        foreach (['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07'] as $d) {
            $this->attempt("$d 03:00:00", 10);
        }
        $this->vocabDays(['2026-12-02', '2026-12-04', '2026-12-06', '2026-12-09']); // Dec 1-7 = 7 days (freeze), Dec 8 missed
        $this->assertSame(['current' => 8, 'longest' => 8, 'freezes_available' => 0], $this->summary()['study']['streak']);
        $this->assertSame(['current' => 8, 'longest' => 8, 'freezes_available' => 0],
            $this->actingAs($this->user)->getJson('/api/v1/vocabulary/progress')->assertOk()->json('data.streak'), 'one streak everywhere');
    }

    public function test_streaks_count_back_from_today_or_yesterday(): void
    {
        foreach (['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'] as $day) { // run of 4 (local 10:00)
            $this->attempt("$day 03:00:00", status: AttemptStatus::ABANDONED);
        }
        $this->attempt('2026-12-08 03:00:00', 10);
        $this->attempt('2026-12-08 05:00:00', 10); // same local day twice
        $this->attempt('2026-12-08 17:30:00', 10); // 00:30 Dec 9 local
        $this->assertSame(['current' => 2, 'longest' => 4, 'freezes_available' => 0], $this->summary()['study']['streak']); // yesterday-based

        $this->attempt('2026-12-09 17:10:00', 10); // 00:10 Dec 10 local = today
        $this->assertSame(['current' => 3, 'longest' => 4, 'freezes_available' => 0], $this->summary()['study']['streak']);

        $this->attempt('2025-10-01 03:00:00', 10); // older than 400 days: ignored
        $this->assertSame(['current' => 3, 'longest' => 4, 'freezes_available' => 0], $this->summary('?range=all')['study']['streak']);
    }

    public function test_study_seconds_are_capped(): void
    {
        $this->attempt('2026-12-09 01:00:00', 10, minutes: 300);                       // no deadline: 3 h cap
        $this->attempt('2026-12-09 08:00:00', 10, minutes: 40, deadlineMinutes: 30);  // deadline: 30 min cap
        $this->attempt('2026-12-09 09:00:00', minutes: 20, status: AttemptStatus::IN_PROGRESS); // last activity
        $this->assertSame(10800 + 1800 + 1200, $this->summary()['study']['total_seconds']);
    }

    public function test_superseded_scores_are_ignored_and_history_shape(): void
    {
        $a = $this->attempt('2026-12-09 03:00:00', 20, band: 5.5);
        ScoringRecord::query()->where('exam_attempt_id', $a->id)->update(['status' => 'SUPERSEDED']);
        $this->record($a, Skill::LISTENING, 32, 40, 7.5);
        $this->set->forceFill(['thumbnail_path' => 'exam-thumbnails/x.png'])->save();

        $d = $this->summary();
        $this->assertSame(7.5, $d['latest_band']['band']);
        $this->assertNull($d['latest_band']['previous']);
        $this->assertSame(0.8, $d['skills'][0]['average_accuracy']);
        $this->assertSame([
            'attempt_id' => $a->public_id, 'status' => 'SUBMITTED', 'mode' => 'PART_TEST',
            'started_at' => '2026-12-09T03:00:00+00:00', 'submitted_at' => '2026-12-09T03:30:00+00:00',
            'raw_score' => 32, 'raw_max' => 40, 'band' => 7.5,
            'exam' => ['title' => 'Listening test', 'slug' => 'listening-test-1', 'skill' => 'LISTENING', 'kind' => 'PART_TEST', 'thumbnail_url' => url('storage/exam-thumbnails/x.png')],
        ], $d['history'][0]);
    }

    public function test_history_keeps_the_newest_ten_and_full_mocks_sum_their_skills(): void
    {
        for ($i = 1; $i <= 11; $i++) {
            $this->attempt(sprintf('2026-12-%02d 03:00:00', $i <= 9 ? $i : 9), 10, band: 4.0, minutes: $i);
        }
        $mock = $this->attempt('2026-12-10 01:00:00', 30, band: 7.0);
        $this->record($mock, Skill::READING, 35, 40, 8.0);

        $d = $this->summary();
        $this->assertCount(10, $d['history']);
        $this->assertSame($mock->public_id, $d['history'][0]['attempt_id']);
        $this->assertSame([65, 80, null], [$d['history'][0]['raw_score'], $d['history'][0]['raw_max'], $d['history'][0]['band']]);
        $this->assertSame(8, $d['skills'][1]['latest_band']);
        $this->assertSame(1, $d['skills'][1]['attempts']);
        $this->assertSame(12, $d['skills'][0]['attempts']);
    }
}
