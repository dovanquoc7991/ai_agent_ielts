<?php

namespace Tests\Feature\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\PublicationStatus;
use App\Enums\ResultStatus;
use App\Enums\Skill;
use App\Models\ExamAttempt;
use App\Models\ExamVersion;
use App\Models\ScoringRecord;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Catalog `last_result`: the learner's most recent SUBMITTED attempt of the set (list and detail). */
class CatalogLastResultTest extends AttemptTestCase
{
    private function make(User $user, ?ExamVersion $version = null, AttemptStatus $status = AttemptStatus::SUBMITTED, ?string $submittedAt = '2026-12-01 10:00:00',
        ExamMode $mode = ExamMode::PART_TEST): ExamAttempt
    {
        return ExamAttempt::factory()->create([
            'user_id' => $user->id, 'exam_version_id' => ($version ?? $this->version)->id, 'mode' => $mode,
            'status' => $status, 'result_status' => $status->hasResult() ? ResultStatus::COMPLETE : ResultStatus::PENDING,
            'started_at' => Carbon::parse('2026-12-01 09:00:00'),
            'submitted_at' => $status === AttemptStatus::SUBMITTED && $submittedAt !== null ? Carbon::parse($submittedAt) : null,
            'expired_at' => $status === AttemptStatus::EXPIRED ? Carbon::parse('2026-12-01 10:00:00') : null,
        ]);
    }

    private function record(ExamAttempt $a, Skill $skill, float $raw, int $max, ?float $band): void
    {
        ScoringRecord::create([
            'exam_attempt_id' => $a->id, 'skill' => $skill, 'scope' => 'SKILL', 'source' => 'AUTO', 'status' => 'VERIFIED',
            'raw_score' => $raw, 'raw_max' => $max, 'band' => $band, 'evaluated_at' => now(),
        ]);
    }

    private function lastResult(User $user, string $slug = 'listening-test-1'): ?array
    {
        $list = collect($this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data'))->firstWhere('slug', $slug);
        $detail = $this->actingAs($user)->getJson('/api/v1/exams/'.$slug)->assertOk()->json('data');
        $this->assertArrayHasKey('last_result', $list);
        $this->assertSame($list['last_result'], $detail['last_result'], 'list and detail agree');

        return $list['last_result'];
    }

    private function secondVersion(): ExamVersion
    {
        return ExamVersion::factory()->create(['exam_set_id' => $this->set->id, 'version' => 2, 'status' => PublicationStatus::PUBLISHED]);
    }

    public function test_null_when_never_completed_or_only_unfinished_attempts(): void
    {
        $this->makeExam();
        $user = $this->student();
        $this->assertNull($this->lastResult($user));

        $this->make($user, status: AttemptStatus::EXPIRED);
        $this->make($user, status: AttemptStatus::ABANDONED);
        $this->make($user, status: AttemptStatus::VOIDED);
        $this->make($user, status: AttemptStatus::IN_PROGRESS);
        $this->assertNull($this->lastResult($user));
    }

    public function test_picks_the_newest_submitted_across_versions_and_modes_and_never_other_users(): void
    {
        $this->makeExam();
        $user = $this->student();
        $other = $this->student();
        $v2 = $this->secondVersion();

        $this->make($user, status: AttemptStatus::SUBMITTED, submittedAt: '2026-12-01 10:00:00');
        $newest = $this->make($user, $v2, submittedAt: '2026-12-03 10:00:00', mode: ExamMode::SKILL_TEST);
        $this->make($user, submittedAt: '2026-12-02 10:00:00');
        $this->make($user, $v2, status: AttemptStatus::EXPIRED); // newer but not completed
        $this->make($other, $v2, submittedAt: '2026-12-05 10:00:00');

        $res = $this->lastResult($user);
        $this->assertSame($newest->public_id, $res['attempt_id']);
        $this->assertSame(Carbon::parse('2026-12-03 10:00:00')->toIso8601String(), $res['submitted_at']);
        $this->assertSame(['attempt_id', 'submitted_at', 'score'], array_keys($res));
        $this->assertNull($res['score']); // no scoring record

        $this->assertNotSame($newest->public_id, $this->lastResult($other)['attempt_id']);
    }

    public function test_ties_on_submitted_at_resolve_by_highest_id(): void
    {
        $this->makeExam();
        $user = $this->student();
        $this->make($user);
        $second = $this->make($user);
        $this->assertSame($second->public_id, $this->lastResult($user)['attempt_id']);
    }

    public function test_score_shape_for_a_single_skill_attempt(): void
    {
        $this->makeExam();
        $user = $this->student();
        $a = $this->make($user);
        $this->record($a, Skill::LISTENING, 30, 40, 7.5);

        $this->assertEquals([
            'raw_score' => 30.0, 'raw_max' => 40, 'percentage' => 75.0, 'band' => 7.5,
            'bands' => [['skill' => 'LISTENING', 'raw_score' => 30.0, 'raw_max' => 40, 'band' => 7.5]],
        ], $this->lastResult($user)['score']);
    }

    public function test_score_shape_for_a_full_mock_has_no_overall_band(): void
    {
        $this->makeExam(ExamMode::FULL_MOCK);
        $user = $this->student();
        $a = $this->make($user, mode: ExamMode::FULL_MOCK);
        $this->record($a, Skill::LISTENING, 30, 40, 7.5);
        $this->record($a, Skill::READING, 20, 40, 6.0);

        $score = $this->lastResult($user)['score'];
        $this->assertEquals(50.0, $score['raw_score']);
        $this->assertSame(80, $score['raw_max']);
        $this->assertEquals(62.5, $score['percentage']);
        $this->assertNull($score['band']);
        $this->assertEquals([
            ['skill' => 'LISTENING', 'raw_score' => 30.0, 'raw_max' => 40, 'band' => 7.5],
            ['skill' => 'READING', 'raw_score' => 20.0, 'raw_max' => 40, 'band' => 6.0],
        ], $score['bands']);
    }

    public function test_query_count_is_constant_with_completed_attempts(): void
    {
        $user = $this->student();
        $this->makeExam(ExamMode::PART_TEST, [], 'set-1');
        $this->record($this->make($user), Skill::LISTENING, 10, 40, 5.0);

        $count = function () use ($user): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAs($user)->getJson('/api/v1/exams')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };
        $one = $count();
        foreach (['set-2', 'set-3', 'set-4'] as $slug) {
            $this->makeExam(ExamMode::PART_TEST, [], $slug);
            $this->record($this->make($user), Skill::LISTENING, 20, 40, 6.0);
        }
        $items = $this->actingAs($user)->getJson('/api/v1/exams')->json('data');
        $this->assertCount(4, $items);
        $this->assertNotContains(null, array_column($items, 'last_result'));
        $this->assertSame($one, $count());
    }
}
