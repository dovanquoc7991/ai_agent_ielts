<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;

/** Idempotent, immutable submit and Listening raw scoring against a fixture exam (acceptance 6 and 7). */
class AttemptSubmitScoringTest extends AttemptTestCase
{
    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeExam(ExamMode::PART_TEST);
        $this->user = $this->student();
    }

    private function scoreOf(array $answers): array
    {
        $user = $this->student();
        $id = $this->begin($user, 'score-'.bin2hex(random_bytes(4)));
        if ($answers !== []) {
            $this->putAnswers($user, $id, $answers)->assertOk();
        }
        $res = $this->submitAttempt($user, $id)->assertOk();

        return [(float) $res->json('data.score.raw_score'), (int) $res->json('data.score.raw_max'), $res];
    }

    public function test_raw_score_matches_the_answer_key_for_the_fixture_exam(): void
    {
        [$score, $max, $res] = $this->scoreOf($this->allCorrect());

        $this->assertSame(11.0, $score);
        $this->assertSame(11, $max);
        $res->assertJsonPath('data.score.percentage', 100)->assertJsonPath('data.score.source', 'AUTO')
            ->assertJsonPath('data.score.status', 'VERIFIED')->assertJsonPath('data.band', null)->assertJsonPath('data.attempt.status', 'SUBMITTED');
    }

    public function test_a_partly_right_attempt_scores_per_question(): void
    {
        [$score, $max] = $this->scoreOf([
            $this->answer(1, '9 AM'),           // accepted variant, case-insensitive
            $this->answer(2, 'Tuesdays'),       // wrong
            $this->answer(3, '  green.  '),     // trimmed, trailing punctuation stripped
            $this->answer(6, 'A'),              // wrong option
            $this->answer(7, 'c'),              // right
            $this->answer(8, 'ii'),             // right
            $this->answer(9, 'iii'),            // wrong
            $this->answer(10, 'FRONT   desk'),  // whitespace collapsed
        ]);

        $this->assertSame(5.0, $score); // 1, 3, 7, 8, 10
        $this->assertSame(11, $max);
    }

    public function test_free_text_over_the_word_limit_is_incorrect_and_no_fuzzy_matching_is_applied(): void
    {
        [$score] = $this->scoreOf([
            $this->answer(1, 'nine in the morning'), // 4 words, limit is 2
            $this->answer(2, 'Mondey'),              // misspelling
            $this->answer(3, 'gren'),
        ]);

        $this->assertSame(0.0, $score);
    }

    public function test_choose_two_is_an_unordered_set_in_which_each_selection_scores_once(): void
    {
        $this->assertSame(2.0, $this->scoreOf([$this->answer(4, 'C'), $this->answer(5, 'A')])[0], 'either order');
        $this->assertSame(2.0, $this->scoreOf([$this->answer(4, 'A'), $this->answer(5, 'C')])[0]);
        $this->assertSame(1.0, $this->scoreOf([$this->answer(4, 'A'), $this->answer(5, 'A')])[0], 'a duplicate earns nothing');
        $this->assertSame(1.0, $this->scoreOf([$this->answer(4, 'A'), $this->answer(5, 'B')])[0]);
        $this->assertSame(0.0, $this->scoreOf([$this->answer(4, 'D'), $this->answer(5, 'E')])[0]);
        $this->assertSame(1.0, $this->scoreOf([$this->answer(5, 'C')])[0], 'one answered slot');
    }

    public function test_an_empty_attempt_scores_zero_and_writes_no_rows_for_unanswered_questions(): void
    {
        [$score, $max] = $this->scoreOf([]);
        $this->assertSame(0.0, $score);
        $this->assertSame(11, $max);
        $this->assertSame(0, AttemptAnswer::count(), 'finalize must not amplify one start into one row per question');
        $attempt = ExamAttempt::query()->latest('id')->firstOrFail();
        $res = $this->actingAs($attempt->user)->getJson("/api/v1/attempts/{$attempt->public_id}/result")->assertOk();
        $q = $res->json('data.review.sections.0.parts.0.items.0.group.questions.0');
        $this->assertEquals(['answer' => null, 'is_correct' => false, 'marks_awarded' => 0], $q['result']);
    }

    public function test_grading_marks_each_answer_row_and_appends_one_auto_scoring_record(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'wrong')])->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();

        $this->assertTrue(AttemptAnswer::where('question_id', $this->questions[1]->id)->firstOrFail()->is_correct);
        $this->assertSame('1.0', AttemptAnswer::where('question_id', $this->questions[1]->id)->firstOrFail()->marks_awarded);
        $this->assertFalse(AttemptAnswer::where('question_id', $this->questions[2]->id)->firstOrFail()->is_correct);

        $record = ScoringRecord::firstOrFail();
        $this->assertSame('LISTENING', $record->skill->value);
        $this->assertSame('SKILL', $record->scope->value);
        $this->assertSame('AUTO', $record->source->value);
        $this->assertSame('VERIFIED', $record->status->value);
        $this->assertSame(1.0, (float) $record->raw_score);
        $this->assertSame(11, $record->raw_max);
        $this->assertNull($record->supersedes_id);
        $this->assertNotNull($record->evaluated_at);
        $this->assertSame('COMPLETE', $this->attemptModel($id)->result_status->value);
    }

    public function test_submit_applies_a_final_batch_under_the_same_client_seq_rule(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, [$this->answer(1, 'nine', 5)])->assertOk();

        $res = $this->submitAttempt($this->user, $id, ['client_id' => self::CLIENT_A, 'answers' => [
            $this->answer(1, 'stale', 3), // older than the stored seq 5: ignored
            $this->answer(2, 'mondays', 1),
        ]])->assertOk();

        $res->assertJsonPath('data.score.raw_score', 2);
        $this->assertSame(['text' => 'nine'], AttemptAnswer::where('question_id', $this->questions[1]->id)->firstOrFail()->answer);
    }

    public function test_submit_is_idempotent_a_repeat_returns_the_same_result_and_grades_nothing_again(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, $this->allCorrect())->assertOk();

        $first = $this->submitAttempt($this->user, $id)->assertOk();
        $this->assertNull($first->headers->get('Idempotent-Replayed'));
        $submittedAt = $this->attemptModel($id)->submitted_at;

        $this->travel(5)->minutes();
        $second = $this->submitAttempt($this->user, $id)->assertOk();
        $second->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame($first->json('data'), $second->json('data'));

        $this->assertSame(1, ScoringRecord::count());
        $this->assertEquals($submittedAt, $this->attemptModel($id)->submitted_at, 'submitted_at is never rewritten');
    }

    public function test_a_submitted_attempt_is_immutable(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, $this->allCorrect())->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();
        $before = AttemptAnswer::orderBy('id')->get(['question_id', 'answer', 'client_seq', 'is_correct'])->toArray();

        $this->putAnswers($this->user, $id, [$this->answer(1, 'changed', 99)])->assertStatus(409)->assertJsonPath('reason', 'attempt_closed');
        $this->submitAttempt($this->user, $id, ['client_id' => self::CLIENT_A, 'answers' => [$this->answer(1, 'changed', 99)]])->assertOk()
            ->assertHeader('Idempotent-Replayed', 'true'); // a replay of the stored result, nothing applied
        $this->actingAs($this->user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk()
            ->assertJsonPath('data.status', 'SUBMITTED')->assertJsonPath('data.content', null);

        $this->assertSame($before, AttemptAnswer::orderBy('id')->get(['question_id', 'answer', 'client_seq', 'is_correct'])->toArray());
        $this->assertSame(self::CLIENT_A, $this->attemptModel($id)->active_client_id);
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_two_tabs_submitting_one_after_the_other_end_the_attempt_once(): void
    {
        $id = $this->begin($this->user);
        $this->actingAs($this->user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();

        $this->submitAttempt($this->user, $id, ['client_id' => self::CLIENT_B])->assertOk();
        $this->submitAttempt($this->user, $id, ['client_id' => self::CLIENT_A])->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_the_result_is_refused_while_the_attempt_is_in_progress(): void
    {
        $id = $this->begin($this->user);
        $this->actingAs($this->user)->getJson("/api/v1/attempts/$id/result")->assertStatus(409)->assertJsonPath('reason', 'attempt_not_finished');
    }

    public function test_result_review_shows_correctness_keys_explanations_and_transcript_when_the_version_opts_in(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['feedback' => ['mode' => 'after_submit', 'explanations' => true]]], slug: 'with-expl');
        $id = $this->startAttempt($this->user, 'with-expl')->assertCreated()->json('data.id');
        $this->putAnswers($this->user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'wrong')])->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();

        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $res->assertJsonPath('data.attempt.mode', 'PART_TEST')->assertJsonPath('data.attempt.exam.title', 'Listening test')
            ->assertJsonPath('data.score.raw_score', 1)->assertJsonPath('data.score.raw_max', 11);
        $this->assertIsInt($res->json('data.attempt.time_taken_seconds'));

        $items = $res->json('data.review.sections.0.parts.0.items');
        $q1 = $items[0]['group']['questions'][0];
        $q2 = $items[0]['group']['questions'][1];
        $this->assertEquals(['answer' => 'nine', 'is_correct' => true, 'marks_awarded' => 1], array_diff_key($q1['result'], ['correct_answers' => 1, 'explanation' => 1]));
        $this->assertSame(['nine', '9 am'], $q1['result']['correct_answers']);
        $this->assertSame(['en' => 'EXPLAIN-1-0'], $q1['result']['explanation']);
        $this->assertFalse($q2['result']['is_correct']);
        $this->assertSame('SECRET TRANSCRIPT TEXT', $res->json('data.review.sections.0.parts.0.passage.transcript'));
    }

    public function test_part_test_default_shows_score_and_correctness_but_no_keys_explanations_or_transcript(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, [$this->answer(1, 'nine')])->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();

        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $q1 = $res->json('data.review.sections.0.parts.0.items.0.group.questions.0');
        $this->assertTrue($q1['result']['is_correct']);
        $this->assertArrayNotHasKey('correct_answers', $q1['result']);
        $this->assertArrayNotHasKey('explanation', $q1['result']);
        $this->assertArrayNotHasKey('transcript', $res->json('data.review.sections.0.parts.0.passage'));
        $this->assertStringNotContainsString('SECRET TRANSCRIPT', $res->getContent());
    }

    public function test_feedback_none_returns_only_the_raw_score(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['feedback' => ['mode' => 'none']]], slug: 'no-feedback');
        $id = $this->startAttempt($this->user, 'no-feedback')->assertCreated()->json('data.id');
        $this->submitAttempt($this->user, $id)->assertOk()->assertJsonPath('data.review', null)->assertJsonPath('data.score.raw_max', 11);
    }

    public function test_history_lists_own_attempts_with_scores_and_filters(): void
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, $this->allCorrect())->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();
        $running = $this->begin($this->user, 'second-start-1');
        $other = $this->student();
        $this->begin($other, 'other-user-1');

        $res = $this->actingAs($this->user)->getJson('/api/v1/attempts')->assertOk();
        $this->assertSame([$running, $id], array_column($res->json('data'), 'id'));
        $res->assertJsonPath('data.1.score.raw_score', 11)->assertJsonPath('data.1.score.percentage', 100)->assertJsonPath('data.0.score', null)
            ->assertJsonPath('meta.total', 2);
        $this->assertSame([$id], array_column($this->actingAs($this->user)->getJson('/api/v1/attempts?status=SUBMITTED')->json('data'), 'id'));
        $this->actingAs($this->user)->getJson('/api/v1/attempts?status=BOGUS')->assertStatus(422);
    }
}
