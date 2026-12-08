<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\User;
use Illuminate\Support\Facades\Artisan;

/**
 * When an attempt counts toward the monthly quota (ADR-018): once 10% of its questions hold an answer (minimum 1) or
 * when it is submitted, set once. Unfinished attempts below 10% that expire or are abandoned never count.
 * The fixture has 11 questions, so the threshold is ceil(1.1) = 2 answers.
 */
class AttemptQuotaCountingTest extends AttemptTestCase
{
    public function test_the_attempt_counts_once_ten_percent_of_its_questions_are_answered(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);

        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk();
        $this->assertNull($this->attemptModel($id)->counted_at, '1 of 11 is below 10%');

        // A flag or a cleared value is not an answer.
        $this->putAnswers($user, $id, [$this->answer(2, null, 1, flagged: true)])->assertOk();
        $this->assertNull($this->attemptModel($id)->counted_at);

        $this->putAnswers($user, $id, [$this->answer(2, 'mondays', 2)])->assertOk();
        $counted = $this->attemptModel($id)->counted_at;
        $this->assertNotNull($counted);

        // Set once: later saves and the submit never move it.
        $this->travel(5)->seconds();
        $this->putAnswers($user, $id, [$this->answer(3, 'green')])->assertOk();
        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk();
        $this->assertTrue($counted->equalTo($this->attemptModel($id)->counted_at));
    }

    public function test_clearing_answers_after_counting_does_not_uncount(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'mondays')])->assertOk();

        $this->putAnswers($user, $id, [$this->answer(1, null, 2), $this->answer(2, null, 2)])->assertOk();
        $this->assertNotNull($this->attemptModel($id)->counted_at);
    }

    public function test_the_threshold_is_configurable_with_a_minimum_of_one_answer(): void
    {
        config(['exam.quota_count_threshold' => 0.0]);
        $this->makeExam(ExamMode::SKILL_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);

        $this->putAnswers($user, $id, [$this->answer(1, null, 1, flagged: true)])->assertOk();
        $this->assertNull($this->attemptModel($id)->counted_at, 'zero answers never count');
        $this->putAnswers($user, $id, [$this->answer(1, 'nine', 2)])->assertOk();
        $this->assertNotNull($this->attemptModel($id)->counted_at);
    }

    public function test_a_submit_counts_even_without_answers(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);

        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk();
        $this->assertNotNull($this->attemptModel($id)->counted_at);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertOk()
            ->assertJsonPath('data.quotas.PART_TEST.used', 1)->assertJsonPath('data.quotas.PART_TEST.open', 0);
    }

    public function test_an_expired_attempt_below_the_threshold_never_counts(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk();

        $this->travel(2)->hours();
        Artisan::call('attempts:expire');
        $this->assertSame('EXPIRED', $this->attemptModel($id)->status->value);
        $this->assertNull($this->attemptModel($id)->counted_at);

        // A late submit of the expired attempt replays the result and does not count it either.
        $this->submitAttempt($user, $id)->assertOk();
        $this->assertNull($this->attemptModel($id)->counted_at);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertJsonPath('data.quotas.PART_TEST.used', 0);
        // An uncounted attempt never hands out the review (answer keys, explanations): that would bypass the quota.
        $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk()->assertJsonPath('data.review', null);
    }

    public function test_an_abandoned_attempt_below_the_threshold_never_counts(): void
    {
        // Abandoning needs an attempt without a hard deadline: the version turns the Skill Test timer off.
        $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['timer' => ['scope' => 'none', 'enforced' => false]]]);
        $user = User::factory()->create();
        $id = $this->begin($user);

        $this->travel(8)->days();
        Artisan::call('attempts:expire');
        $this->assertSame('ABANDONED', $this->attemptModel($id)->status->value);
        $this->assertNull($this->attemptModel($id)->counted_at);
        $this->actingAs($user)->getJson('/api/v1/me/plan')
            ->assertJsonPath('data.quotas.SKILL_TEST.used', 0)->assertJsonPath('data.quotas.SKILL_TEST.open', 0);
    }

    public function test_an_expired_attempt_counted_before_expiry_stays_counted(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'mondays')])->assertOk();

        $this->travel(2)->hours();
        $this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk()->assertJsonPath('data.status', 'EXPIRED');
        $this->assertNotNull($this->attemptModel($id)->counted_at);
        $this->assertNotNull($this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->json('data.review'));
    }

    public function test_the_attempt_list_reports_answered_over_total_questions_only_while_in_progress(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, 'nine'), $this->answer(2, null, 1, flagged: true)])->assertOk();

        $row = $this->actingAs($user)->getJson('/api/v1/attempts?status=IN_PROGRESS')->assertOk()->json('data.0');
        $this->assertSame(['answered' => 1, 'total' => 11], $row['progress']);

        $this->submitAttempt($user, $id, ['client_id' => self::CLIENT_A])->assertOk();
        $this->actingAs($user)->getJson('/api/v1/attempts')->assertOk()->assertJsonPath('data.0.progress', null);
    }
}
