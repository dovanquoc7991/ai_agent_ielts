<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\AttemptAnswer;
use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Support\Facades\RateLimiter;

/** Autosave, flags, last position, refresh/resume and single-writer takeover (EXAM_ENGINE_ARCHITECTURE section 7). */
class AttemptAnswersTest extends AttemptTestCase
{
    private User $user;

    private string $id;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeExam(ExamMode::PART_TEST);
        $this->user = $this->student();
        $this->id = $this->begin($this->user);
    }

    public function test_a_batch_is_saved_and_returned_with_server_time(): void
    {
        $res = $this->putAnswers($this->user, $this->id, [$this->answer(1, ' nine '), $this->answer(6, 'B')])->assertOk();
        $res->assertJsonPath('data.status', 'IN_PROGRESS')->assertJsonPath('data.results.0.applied', true)
            ->assertJsonPath('data.results.0.client_seq', 1)->assertJsonPath('data.results.0.question_id', $this->questions[1]->public_id)
            ->assertJsonStructure(['data' => ['server_now', 'deadline_at']])->assertHeader('Cache-Control', 'no-store, private');

        $rows = AttemptAnswer::query()->orderBy('question_id')->get();
        $this->assertCount(2, $rows);
        $this->assertSame(['text' => 'nine'], AttemptAnswer::where('question_id', $this->questions[1]->id)->firstOrFail()->answer);
        $this->assertNotNull($rows->first()->answered_at);
        $this->assertNull($rows->first()->is_correct, 'nothing is graded while IN_PROGRESS');
    }

    public function test_client_seq_makes_retries_and_reordered_batches_safe(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'first', 1)])->assertOk();
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'third', 3)])->assertOk()->assertJsonPath('data.results.0.applied', true);

        // A delayed older batch and an exact duplicate are accepted as no-ops: the newer answer survives.
        $old = $this->putAnswers($this->user, $this->id, [$this->answer(1, 'second', 2)])->assertOk();
        $old->assertJsonPath('data.results.0.applied', false)->assertJsonPath('data.results.0.client_seq', 3);
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'third', 3)])->assertOk()->assertJsonPath('data.results.0.applied', false);

        $this->assertSame(['text' => 'third'], AttemptAnswer::firstOrFail()->answer);
        $this->assertSame(1, AttemptAnswer::count());
    }

    public function test_one_batch_with_the_same_question_twice_keeps_the_highest_seq(): void
    {
        $res = $this->putAnswers($this->user, $this->id, [$this->answer(2, 'two', 2), $this->answer(2, 'one', 1)])->assertOk();
        $res->assertJsonPath('data.results.0.applied', true)->assertJsonPath('data.results.1.applied', false);
        $this->assertSame(['text' => 'two'], AttemptAnswer::firstOrFail()->answer);
    }

    public function test_an_answer_can_be_cleared_and_a_flag_toggled_with_new_sequence_numbers(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine', 1)])->assertOk();
        $this->putAnswers($this->user, $this->id, [['question_id' => $this->questions[1]->public_id, 'client_seq' => 2, 'flagged' => true]])->assertOk();
        $row = AttemptAnswer::firstOrFail();
        $this->assertTrue($row->is_flagged);
        $this->assertSame(['text' => 'nine'], $row->answer, 'a flag-only item leaves the answer alone');

        $this->putAnswers($this->user, $this->id, [$this->answer(1, null, 3, flagged: false)])->assertOk();
        $row->refresh();
        $this->assertFalse($row->is_flagged);
        $this->assertNull($row->answer);
        $this->assertNull($row->answered_at);

        $this->putAnswers($this->user, $this->id, [$this->answer(2, '', 1)])->assertOk();
        $this->assertNull(AttemptAnswer::where('question_id', $this->questions[2]->id)->firstOrFail()->answer, 'an empty string clears');
    }

    public function test_an_item_needs_a_value_or_a_flag_and_unknown_keys_are_rejected(): void
    {
        $q = $this->questions[1]->public_id;
        $this->putAnswers($this->user, $this->id, [['question_id' => $q, 'client_seq' => 1]])->assertStatus(422)->assertJsonValidationErrors('answers.0');
        $this->putAnswers($this->user, $this->id, [['question_id' => $q, 'client_seq' => 1, 'value' => 'x', 'is_correct' => true]])
            ->assertStatus(422)->assertJsonValidationErrors('answers.0');
        $this->putAnswers($this->user, $this->id, [['question_id' => $q, 'client_seq' => 0, 'value' => 'x']])->assertStatus(422)->assertJsonValidationErrors('answers.0.client_seq');
        $this->putAnswers($this->user, $this->id, [['question_id' => $q, 'client_seq' => 1, 'value' => str_repeat('x', 501)]])->assertStatus(422)->assertJsonValidationErrors('answers.0.value');
        $this->putAnswers($this->user, $this->id, [])->assertStatus(422)->assertJsonValidationErrors('answers');
        $this->assertSame(0, AttemptAnswer::count());
    }

    public function test_option_questions_only_accept_one_of_their_options_and_store_the_canonical_label(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(6, 'Z')])->assertStatus(422)->assertJsonValidationErrors('answers.0.value');
        $this->putAnswers($this->user, $this->id, [$this->answer(8, 'iv')])->assertStatus(422)->assertJsonValidationErrors('answers.0.value');
        $this->putAnswers($this->user, $this->id, [$this->answer(4, 'x')])->assertStatus(422);
        $this->assertSame(0, AttemptAnswer::count(), 'a rejected batch writes nothing');

        $this->putAnswers($this->user, $this->id, [$this->answer(6, 'b'), $this->answer(8, 'II')])->assertOk();
        $this->assertSame(['text' => 'B'], AttemptAnswer::where('question_id', $this->questions[6]->id)->firstOrFail()->answer);
        $this->assertSame(['text' => 'ii'], AttemptAnswer::where('question_id', $this->questions[8]->id)->firstOrFail()->answer);
    }

    public function test_a_question_of_another_exam_is_rejected(): void
    {
        $other = $this->makeExam(ExamMode::PART_TEST, slug: 'other-exam');
        $foreign = $this->questions[1]->public_id; // makeExam replaced the fixture map: these belong to the other exam
        $res = $this->actingAs($this->user)->putJson("/api/v1/attempts/{$this->id}/answers", [
            'client_id' => self::CLIENT_A, 'answers' => [['question_id' => $foreign, 'client_seq' => 1, 'value' => 'x']],
        ]);
        $res->assertStatus(422)->assertJsonValidationErrors('answers.0.question_id');
        $this->assertSame(0, AttemptAnswer::count());
        $this->assertNotNull($other);
    }

    public function test_last_position_is_stored_and_restored_after_a_refresh(): void
    {
        $position = ['question_id' => $this->questions[3]->public_id, 'number' => 3, 'part' => 1];
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine')], extra: ['last_position' => $position])->assertOk();
        $this->putAnswers($this->user, $this->id, [$this->answer(2, 'mondays')], extra: ['last_position' => ['bogus' => 1]])->assertStatus(422);

        // "Refresh": a new tab resumes and gets saved answers, flags, position and the server clock.
        $res = $this->actingAs($this->user)->postJson("/api/v1/attempts/{$this->id}/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $res->assertJsonPath('data.last_position.number', 3)->assertJsonPath('data.last_position.part', 1)->assertJsonPath('data.last_position.question_id', $position['question_id'])->assertJsonPath('data.answers.0.value', 'nine')
            ->assertJsonPath('data.answers.0.client_seq', 1)->assertJsonPath('data.answers.0.flagged', false)
            ->assertJsonStructure(['data' => ['server_now', 'started_at', 'deadline_at', 'content' => ['sections']]]);
        $this->assertSame(self::CLIENT_B, $this->attemptModel($this->id)->active_client_id);
    }

    public function test_show_returns_saved_state_without_claiming_the_attempt(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine', 1, flagged: true)])->assertOk();
        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/{$this->id}")->assertOk();
        $res->assertJsonPath('data.answers.0.flagged', true)->assertJsonPath('data.status', 'IN_PROGRESS');
        $this->assertSame(self::CLIENT_A, $this->attemptModel($this->id)->active_client_id);
    }

    public function test_the_content_carries_question_numbers_and_the_exam_outline(): void
    {
        $res = $this->actingAs($this->user)->getJson("/api/v1/attempts/{$this->id}")->assertOk();
        $items = $res->json('data.content.sections.0.parts.0.items');
        $this->assertCount(5, $items);
        $this->assertSame([1, 3], [$items[0]['number_start'], $items[0]['number_end']]);
        $this->assertSame([1, 2, 3], array_column($items[0]['group']['questions'], 'number'));
        $this->assertSame([4, 5], array_column($items[1]['group']['questions'], 'number'));
        $this->assertSame($this->audio->public_id, $res->json('data.content.sections.0.parts.0.passage.audio.id'));
        $this->assertSame($this->plan->public_id, $items[4]['group']['payload']['image_asset_id']);
    }

    public function test_a_second_tab_takes_over_and_the_first_gets_409_attempt_taken_over(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'from tab A', 1)])->assertOk();
        $this->actingAs($this->user)->postJson("/api/v1/attempts/{$this->id}/resume", ['client_id' => self::CLIENT_B])->assertOk();

        $stale = $this->putAnswers($this->user, $this->id, [$this->answer(1, 'stale tab A', 2)], self::CLIENT_A);
        $stale->assertStatus(409)->assertJsonPath('reason', 'attempt_taken_over')->assertJsonPath('code', 'conflict');
        $this->assertSame(['text' => 'from tab A'], AttemptAnswer::firstOrFail()->answer, 'the older tab cannot overwrite');

        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'from tab B', 2)], self::CLIENT_B)->assertOk();
        $this->assertSame(['text' => 'from tab B'], AttemptAnswer::firstOrFail()->answer);
    }

    public function test_a_stale_tab_cannot_submit_with_final_answers_but_a_plain_submit_by_the_owner_works(): void
    {
        $this->actingAs($this->user)->postJson("/api/v1/attempts/{$this->id}/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $this->submitAttempt($this->user, $this->id, ['client_id' => self::CLIENT_A, 'answers' => [$this->answer(1, 'late', 1)]])
            ->assertStatus(409)->assertJsonPath('reason', 'attempt_taken_over');
        $this->assertSame(0, AttemptAnswer::count());
        $this->assertSame('IN_PROGRESS', $this->attemptModel($this->id)->status->value);

        $this->submitAttempt($this->user, $this->id)->assertOk();
    }

    public function test_writes_after_submit_get_409_attempt_closed_and_change_nothing(): void
    {
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'nine', 1)])->assertOk();
        $this->submitAttempt($this->user, $this->id)->assertOk();

        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'changed', 2), $this->answer(2, 'new', 1)])
            ->assertStatus(409)->assertJsonPath('reason', 'attempt_closed');
        $this->assertSame(['text' => 'nine'], AttemptAnswer::where('question_id', $this->questions[1]->id)->firstOrFail()->answer);
    }

    public function test_autosave_has_its_own_throttle_bucket(): void
    {
        RateLimiter::for('exam-autosave', fn () => Limit::perMinute(3)->by('test-bucket'));
        foreach (range(1, 3) as $seq) {
            $this->putAnswers($this->user, $this->id, [$this->answer(1, "v$seq", $seq)])->assertOk();
        }
        $this->putAnswers($this->user, $this->id, [$this->answer(1, 'v4', 4)])->assertStatus(429)->assertJsonPath('code', 'rate_limited');
    }

    public function test_autosave_is_not_counted_against_the_global_api_bucket(): void
    {
        // 62 saves in a minute exceed the global 60/min but stay under the dedicated 120/min bucket.
        foreach (range(1, 62) as $seq) {
            $this->putAnswers($this->user, $this->id, [$this->answer(1, "v$seq", $seq)])->assertOk();
        }
        $this->assertSame(['text' => 'v62'], AttemptAnswer::firstOrFail()->answer);
    }
}
