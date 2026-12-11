<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\Skill;
use App\Models\ExamSection;
use App\Models\User;
use App\Models\UserWord;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Exams\AttemptTestCase;

/** VT-5: saving words from a finished attempt (VOC-24/25) and drill advice after Listening form-completion mistakes (SPL-41). */
class ExamIntegrationTest extends AttemptTestCase
{
    private const SAVE = '/api/v1/vocabulary/my-words';

    private const REC = '/api/v1/vocabulary/spelling/recommendations';

    private User $learner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->makeExam(ExamMode::SKILL_TEST);
        $this->learner = $this->student();
    }

    /** A submitted attempt of the fixture exam with the given answers (number => value). */
    private function submitted(?User $user = null, array $answers = [], ?string $key = null): string
    {
        $user ??= $this->learner;
        $id = $this->begin($user, $key);
        if ($answers) {
            $this->putAnswers($user, $id, array_map(fn ($n, $v) => $this->answer($n, $v), array_keys($answers), $answers))->assertOk();
        }
        $this->submitAttempt($user, $id)->assertOk();

        return $id;
    }

    private function body(string $attempt, array $over = [], array $ref = []): array
    {
        return $over + ['term' => 'curriculum', 'meaning' => 'chuong trinh hoc', 'source' => 'LISTENING',
            'source_ref' => $ref + ['attempt_id' => $attempt, 'question_number' => 3, 'context_sentence' => 'The curriculum is new.']];
    }

    public function test_saves_a_word_from_a_submitted_attempt_with_its_context(): void
    {
        $id = $this->submitted();
        $this->actingAs($this->learner);
        $res = $this->postJson(self::SAVE, $this->body($id))->assertCreated()->assertJsonPath('data.source', 'LISTENING')
            ->assertJsonPath('data.source_ref', ['attempt_id' => $id, 'question_number' => 3, 'context_sentence' => 'The curriculum is new.'])
            ->assertJsonPath('data.example', 'The curriculum is new.');
        $row = UserWord::query()->where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertEquals(['attempt_public_id' => $id, 'question_number' => 3], $row->source_ref);
        $this->assertSame('The curriculum is new.', $row->context_sentence);

        // The list carries the link back to the attempt.
        $this->getJson(self::SAVE.'?source=LISTENING')->assertOk()->assertJsonPath('data.0.source_ref.attempt_id', $id);
        // A question number is optional.
        $this->postJson(self::SAVE, $this->body($id, ['term' => 'syllabus'], ['question_number' => null, 'context_sentence' => null]))->assertCreated()
            ->assertJsonPath('data.source_ref.question_number', null);
    }

    public function test_reading_source_needs_a_reading_section(): void
    {
        $id = $this->submitted();
        $this->actingAs($this->learner);
        $this->postJson(self::SAVE, $this->body($id, ['source' => 'READING']))->assertStatus(422)->assertJsonPath('reason', 'source_mismatch');

        ExamSection::query()->where('exam_version_id', $this->version->id)->update(['skill' => Skill::READING->value]);
        $this->postJson(self::SAVE, $this->body($id, ['source' => 'READING']))->assertCreated()->assertJsonPath('data.source', 'READING');
        $this->postJson(self::SAVE, $this->body($id, ['source' => 'LISTENING', 'term' => 'other']))->assertStatus(422)->assertJsonPath('reason', 'source_mismatch');
    }

    public function test_own_data_only_and_only_after_the_attempt_is_submitted(): void
    {
        $id = $this->submitted();
        $stranger = $this->student();
        $this->actingAs($stranger);
        $this->postJson(self::SAVE, $this->body($id))->assertStatus(422)->assertJsonValidationErrors('source_ref.attempt_id');
        $this->postJson(self::SAVE, $this->body(str_repeat('Z', 26)))->assertStatus(422)->assertJsonValidationErrors('source_ref.attempt_id');
        $this->assertSame(0, UserWord::query()->count());

        $this->actingAs($this->learner);
        $running = $this->attemptModel($this->begin($this->learner, key: 'second-attempt-key'));
        $this->postJson(self::SAVE, $this->body($running->public_id))->assertStatus(422)->assertJsonPath('reason', 'attempt_not_finished');
        $running->forceFill(['status' => AttemptStatus::ABANDONED])->save();
        $this->postJson(self::SAVE, $this->body($running->public_id))->assertStatus(422)->assertJsonPath('reason', 'attempt_not_finished');
        $this->assertSame(0, UserWord::query()->count());
    }

    public function test_validation_of_the_exam_fields(): void
    {
        $id = $this->submitted();
        $this->actingAs($this->learner);
        $this->postJson(self::SAVE, $this->body($id, [], ['question_number' => 99]))->assertStatus(422)->assertJsonPath('reason', 'unknown_question');
        $this->postJson(self::SAVE, $this->body($id, [], ['question_number' => 0]))->assertStatus(422)->assertJsonValidationErrors('source_ref.question_number');
        $this->postJson(self::SAVE, $this->body($id, [], ['context_sentence' => str_repeat('a', 301)]))->assertStatus(422)->assertJsonValidationErrors('source_ref.context_sentence');
        $this->postJson(self::SAVE, $this->body($id, ['source' => 'MISTAKE']))->assertStatus(422)->assertJsonValidationErrors('source');
        $this->postJson(self::SAVE, ['term' => 'a', 'meaning' => 'b', 'source' => 'LISTENING'])->assertStatus(422)->assertJsonValidationErrors('source_ref');
        $this->postJson(self::SAVE, ['term' => 'a', 'meaning' => 'b', 'source_ref' => ['attempt_id' => $id]])->assertStatus(422)->assertJsonValidationErrors('source');
        $this->postJson(self::SAVE, $this->body($id, [], ['evil' => 'x']))->assertStatus(422);
        $this->assertSame(0, UserWord::query()->count());
    }

    public function test_a_review_hidden_attempt_cannot_be_used_as_a_source(): void
    {
        $id = $this->submitted();
        $this->attemptModel($id)->forceFill(['config_snapshot' => ['feedback' => ['mode' => 'none']]])->save();
        $this->actingAs($this->learner);
        $this->postJson(self::SAVE, $this->body($id))->assertStatus(422)->assertJsonPath('reason', 'review_unavailable');
    }

    public function test_duplicates_are_refused_and_a_removed_word_is_restored_with_the_new_context(): void
    {
        $a = $this->submitted();
        $b = $this->submitted(key: 'second-attempt-key');
        $this->actingAs($this->learner);
        $first = $this->postJson(self::SAVE, $this->body($a))->assertCreated()->json('data.id');
        $this->postJson(self::SAVE, $this->body($b, ['term' => ' Curriculum ']))->assertStatus(409)->assertJsonPath('reason', 'already_saved')->assertJsonPath('data.id', $first);
        $this->assertSame(1, UserWord::query()->count());
        $this->assertSame($a, UserWord::query()->first()->source_ref['attempt_public_id'], 'the existing entry is not overwritten');

        $this->deleteJson(self::SAVE."/$first")->assertNoContent();
        $this->postJson(self::SAVE, $this->body($b))->assertOk()->assertJsonPath('restored', true)->assertJsonPath('data.source_ref.attempt_id', $b);
        $this->assertSame(1, UserWord::withTrashed()->count());
    }

    public function test_plain_saves_are_unchanged_and_have_no_source_ref(): void
    {
        $this->actingAs($this->learner);
        $this->postJson(self::SAVE, ['term' => 'plain', 'meaning' => 'x'])->assertCreated()->assertJsonPath('data.source', 'MANUAL')->assertJsonPath('data.source_ref', null);
    }

    // ---- SPL-41 ----

    private function setForm(int $number, string $prompt, string $answer): void
    {
        $q = $this->questions[$number];
        $q->forceFill(['payload' => ['prompt' => $prompt]])->save();
        DB::table('question_answers')->where('question_id', $q->id)->update(['value' => $answer, 'normalized' => strtolower($answer)]);
    }

    public function test_recommends_categories_from_wrong_form_completion_answers(): void
    {
        $this->setForm(1, 'Telephone ____', '07700 900123');
        $this->setForm(2, 'Surname ____', 'Hargreaves');
        $this->setForm(3, 'Booking ref ____', 'B4821');
        $id = $this->submitted(answers: [1 => 'wrong', 2 => 'wrong', 3 => 'b4821', 4 => 'C', 5 => 'A']);
        DB::table('spell_levels')->insert(['user_id' => $this->learner->id, 'category' => 'PHONE', 'level' => 3, 'recent_pct' => 50, 'updated_at' => now()]);

        $this->actingAs($this->learner);
        $res = $this->getJson(self::REC."?attempt=$id")->assertOk()->assertJsonPath('data.attempt_id', $id)
            ->assertJsonPath('data.form_completion', ['total' => 3, 'wrong' => 2])
            ->assertJsonPath('data.recommendations', [
                ['category' => 'NAME', 'level' => 1, 'missed' => 1, 'reason' => 'prompt'],
                ['category' => 'PHONE', 'level' => 3, 'missed' => 1, 'reason' => 'prompt'],
            ]);
        // Never the answers.
        $this->assertStringNotContainsString('Hargreaves', $res->getContent());
        $this->assertStringNotContainsString('07700', $res->getContent());
    }

    public function test_unanswered_and_shape_based_questions_are_classified(): void
    {
        $this->setForm(1, 'Contact ____', '0161 496 0123');   // no keyword: digits only, 6+ digits
        $this->setForm(2, 'Room ____', 'B12');                 // no keyword: contains a digit
        $this->setForm(3, 'Colour ____', 'green');             // nothing to practise
        $id = $this->submitted(answers: [3 => 'blue']);        // 1 and 2 left blank
        $this->actingAs($this->learner);
        $this->getJson(self::REC."?attempt=$id")->assertOk()->assertJsonPath('data.form_completion.wrong', 3)->assertJsonPath('data.recommendations', [
            ['category' => 'ADDRESS', 'level' => 1, 'missed' => 1, 'reason' => 'answer_shape'],
            ['category' => 'PHONE', 'level' => 1, 'missed' => 1, 'reason' => 'answer_shape'],
        ]);
    }

    public function test_all_correct_gives_no_recommendation_and_other_failures_are_refused(): void
    {
        $id = $this->submitted(answers: [1 => 'nine', 2 => 'mondays', 3 => 'green']);
        $this->actingAs($this->learner);
        $this->getJson(self::REC."?attempt=$id")->assertOk()->assertJsonPath('data.recommendations', [])->assertJsonPath('data.form_completion.wrong', 0);

        $this->getJson(self::REC)->assertStatus(422);
        $this->getJson(self::REC.'?attempt=short')->assertStatus(422);
        $this->getJson(self::REC.'?attempt='.str_repeat('Z', 26))->assertNotFound();
        $this->actingAs($this->student());
        $this->getJson(self::REC."?attempt=$id")->assertNotFound();

        $this->actingAs($this->learner);
        $running = $this->begin($this->learner, key: 'running-attempt-key');
        $this->getJson(self::REC."?attempt=$running")->assertStatus(409)->assertJsonPath('reason', 'attempt_not_finished');
        $this->attemptModel($running)->forceFill(['status' => AttemptStatus::ABANDONED])->save();
        $this->getJson(self::REC."?attempt=$running")->assertNotFound();

        $this->app['auth']->forgetGuards();
        $this->getJson(self::REC."?attempt=$id")->assertStatus(401);
    }

    public function test_attempt_with_review_hidden_gives_nothing(): void
    {
        $id = $this->submitted(answers: [1 => 'wrong']);
        $this->attemptModel($id)->forceFill(['config_snapshot' => ['feedback' => ['mode' => 'none']]])->save();
        $this->actingAs($this->learner);
        $this->getJson(self::REC."?attempt=$id")->assertOk()->assertJsonPath('data.form_completion', null)->assertJsonPath('data.recommendations', []);
    }
}
