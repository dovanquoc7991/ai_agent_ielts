<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Enums\Skill;
use App\Models\ExamAttempt;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionExplanation;
use App\Models\QuestionGroup;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\QuestionBank\QuestionBankService;
use App\Services\QuestionBank\QuestionPayloadValidator;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Sprint 9: the attempt engine serves Reading Skill Test and Part Test (Practice was renamed SKILL_TEST on 2026-12-08). One fixture covers every Reading question type
 * (16 numbered questions on one passage); the engine is the same one Listening uses, so these tests focus on what
 * differs: the Reading scoring cases, key protection and passage reuse.
 *
 * Numbers: 1 T/F/NG, 2 Y/N/NG, 3-4 choose TWO, 5 single choice, 6 headings, 7 information, 8 features, 9 sentence
 * endings, 10 sentence completion, 11 summary (no bank), 12 summary (word bank), 13 note completion, 14 short answer,
 * 15 diagram (text), 16 diagram (options).
 */
class ReadingAttemptTest extends AttemptTestCase
{
    private ?Passage $passage = null;

    private MediaAsset $diagram;

    /** @var list<QuestionGroup> */
    private array $groups = [];

    private function makeReadingExam(ExamMode $kind = ExamMode::PART_TEST, string $slug = 'reading-test-1', array $versionConfig = []): ExamSet
    {
        if ($this->passage === null) {
            $this->buildReadingContent();
        }
        $this->set = ExamSet::factory()->create([
            'slug' => $slug, 'title' => 'Reading test', 'kind' => $kind, 'skill' => Skill::READING, 'module' => Module::ACADEMIC,
            'status' => PublicationStatus::PUBLISHED,
        ]);
        $this->version = ExamVersion::factory()->create([
            'exam_set_id' => $this->set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => [$kind->value], 'config' => $versionConfig ?: null, 'content_hash' => hash('sha256', $slug),
        ]);
        $section = ExamSection::factory()->create(['exam_version_id' => $this->version->id, 'skill' => Skill::READING, 'position' => 1, 'title' => 'Reading']);
        $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => $this->passage->id]);
        $n = 1;
        foreach ($this->groups as $i => $group) {
            $count = $group->questions()->count();
            ExamItem::factory()->create(['exam_part_id' => $part->id, 'position' => $i + 1, 'question_group_id' => $group->id, 'number_start' => $n, 'number_end' => $n + $count - 1]);
            foreach ($group->questions()->orderBy('position')->get() as $k => $q) {
                $this->questions[$n + $k] = $q;
            }
            $n += $count;
        }
        $this->set->update(['current_version_id' => $this->version->id]);

        return $this->set->fresh();
    }

    private function buildReadingContent(): void
    {
        $this->diagram = MediaAsset::factory()->image()->create();
        Storage::disk('local')->put($this->diagram->path, 'PNGDATA');
        $this->passage = Passage::factory()->create(['title' => 'Trees in the city', 'body' => '<h4>A</h4><p>Reading body text.</p><h4>B</h4><p>More text.</p>', 'explanation_html' => '<p>EXPLAIN-RPASSAGE</p>', 'frozen_at' => now()]);

        $opts = fn (array $labels) => array_map(fn ($l) => ['label' => $l, 'text' => "Option $l"], $labels);
        $v1 = ['schema_version' => 1];
        $this->groups = [
            $this->readingGroup(QuestionType::TRUE_FALSE_NOT_GIVEN, $v1, [['payload' => $v1 + ['statement' => 'S1'], 'answers' => ['NOT_GIVEN']]], 1),
            $this->readingGroup(QuestionType::YES_NO_NOT_GIVEN, $v1, [['payload' => $v1 + ['statement' => 'S2'], 'answers' => ['YES']]], 2),
            $this->readingGroup(QuestionType::MULTIPLE_CHOICE_MULTI, $v1 + ['prompt' => 'Choose TWO.', 'options' => $opts(['A', 'B', 'C', 'D', 'E']), 'select_count' => 2], [
                ['payload' => $v1, 'answers' => ['A']], ['payload' => $v1, 'answers' => ['C']],
            ], 3, ScoringMode::UNORDERED_SET),
            $this->readingGroup(QuestionType::MULTIPLE_CHOICE_SINGLE, $v1, [['payload' => $v1 + ['prompt' => 'Which?', 'options' => $opts(['A', 'B', 'C'])], 'answers' => ['B']]], 5),
            $this->readingGroup(QuestionType::MATCHING_HEADINGS, $v1 + ['options' => $opts(['i', 'ii', 'iii', 'iv', 'v']), 'options_reusable' => false], [
                ['payload' => $v1 + ['prompt' => 'Paragraph B'], 'answers' => ['iii']],
            ], 6),
            $this->readingGroup(QuestionType::MATCHING_INFORMATION, $v1 + ['options' => $opts(['A', 'B', 'C', 'D', 'E']), 'options_reusable' => true], [
                ['payload' => $v1 + ['prompt' => 'a reason'], 'answers' => ['D']],
            ], 7),
            $this->readingGroup(QuestionType::MATCHING_FEATURES, $v1 + ['options' => $opts(['A', 'B', 'C']), 'options_reusable' => true], [
                ['payload' => $v1 + ['prompt' => 'a city'], 'answers' => ['B']],
            ], 8),
            $this->readingGroup(QuestionType::MATCHING_SENTENCE_ENDINGS, $v1 + ['options' => $opts(['A', 'B', 'C', 'D']), 'options_reusable' => false], [
                ['payload' => $v1 + ['prompt' => 'Trees reduce strain because'], 'answers' => ['C']],
            ], 9),
            $this->readingGroup(QuestionType::SENTENCE_COMPLETION, $v1 + ['max_words' => 2], [
                ['payload' => $v1 + ['prompt' => 'Bees cannot be given ____.'], 'answers' => ['sugar syrup', 'syrup']],
            ], 10),
            $this->readingGroup(QuestionType::SUMMARY_COMPLETION, $v1 + ['max_words' => 1, 'template' => '<p>Water enters through a [[1]].</p>'], [
                ['payload' => $v1, 'answers' => ['gatehouse']],
            ], 11),
            $this->readingGroup(QuestionType::SUMMARY_COMPLETION, $v1 + ['word_bank' => $opts(['A', 'B', 'C']), 'template' => '<p>A [[1]] disease.</p>'], [
                ['payload' => $v1, 'answers' => ['B']],
            ], 12),
            $this->readingGroup(QuestionType::NOTE_TABLE_FLOWCHART_COMPLETION, $v1 + ['max_words' => 1, 'template' => '<ul><li>Soil is [[1]]</li></ul>'], [
                ['payload' => $v1, 'answers' => ['compacted']],
            ], 13),
            $this->readingGroup(QuestionType::SHORT_ANSWER, $v1 + ['max_words' => 2], [
                ['payload' => $v1 + ['prompt' => 'What turned the mill?'], 'answers' => ['a wheel', 'wheel']],
            ], 14),
            $this->readingGroup(QuestionType::DIAGRAM_LABEL_COMPLETION, $v1 + ['image_asset_id' => $this->diagram->public_id, 'max_words' => 1], [
                ['payload' => $v1 + ['marker' => '1', 'x' => 20, 'y' => 30], 'answers' => ['turbine', 'turbines']],
            ], 15),
            $this->readingGroup(QuestionType::DIAGRAM_LABEL_COMPLETION, $v1 + ['image_asset_id' => $this->diagram->public_id, 'options' => $opts(['A', 'B', 'C'])], [
                ['payload' => $v1 + ['marker' => '2'], 'answers' => ['C']],
            ], 16),
        ];
    }

    /** @param list<array{payload: array, answers: list<string>}> $questions */
    private function readingGroup(QuestionType $type, array $payload, array $questions, int $firstNumber, ScoringMode $mode = ScoringMode::ORDERED): QuestionGroup
    {
        $group = QuestionGroup::factory()->create([
            'skill' => Skill::READING, 'question_type' => $type, 'payload' => $payload, 'scoring_mode' => $mode,
            'passage_id' => $this->passage->id, 'frozen_at' => now(),
        ]);
        foreach ($questions as $i => $def) {
            $q = Question::factory()->create(['question_group_id' => $group->id, 'position' => $i + 1, 'payload' => $def['payload']]);
            foreach ($def['answers'] as $k => $value) {
                QuestionAnswer::factory()->create(['question_id' => $q->id, 'value' => $value, 'normalized' => strtolower($value), 'position' => $k + 1, 'is_primary' => $k === 0]);
            }
            QuestionExplanation::factory()->create(['question_id' => $q->id, 'body' => ['en' => "EXPLAIN-R$firstNumber-$i"]]);
        }

        return $group;
    }

    /** @param array<int, string|null> $given number => value @return array<int, bool> number => verdict */
    private function verdicts(array $given, ExamMode $kind = ExamMode::SKILL_TEST): array
    {
        $this->questions = [];
        $this->passage = null;
        $this->makeReadingExam($kind, 'score-'.bin2hex(random_bytes(3)));
        $user = $this->student();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, array_map(fn ($n, $v) => $this->answer($n, $v), array_keys($given), $given))->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $res = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();

        $out = [];
        foreach ($res->json('data.review.sections.0.parts.0.items') as $item) {
            foreach ($item['group']['questions'] as $q) {
                $out[$q['number']] = $q['result']['is_correct'];
            }
        }

        return $out;
    }

    private function allCorrectReading(): array
    {
        return [1 => 'not given', 2 => 'yes', 3 => 'C', 4 => 'A', 5 => 'B', 6 => 'III', 7 => 'd', 8 => 'b', 9 => 'c', 10 => 'Sugar  Syrup.',
            11 => 'Gatehouse', 12 => 'b', 13 => ' compacted ', 14 => 'A Wheel', 15 => 'turbines', 16 => 'c'];
    }

    // -------------------------------------------------------------------------------------------------------------
    // Start, resume, quota, timer
    // -------------------------------------------------------------------------------------------------------------

    public function test_reading_part_test_start_charges_nothing_and_defaults_to_3600_seconds(): void
    {
        $this->makeReadingExam(ExamMode::PART_TEST);
        $user = User::factory()->create(); // FREE plan

        $res = $this->startAttempt($user, key: 'reading-start-001')->assertCreated();
        $res->assertJsonPath('data.mode', 'PART_TEST')->assertJsonPath('data.exam.skill', 'READING')->assertJsonPath('meta.resumed', false);
        $attempt = ExamAttempt::firstOrFail();
        $this->assertSame(3600, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
        $this->assertNull($attempt->counted_at);

        // The same key replays, a second key resumes.
        $this->startAttempt($user, key: 'reading-start-001')->assertOk();
        $this->startAttempt($user, key: 'reading-start-002', client: self::CLIENT_B)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->assertSame(1, ExamAttempt::count());
    }

    public function test_a_reading_skill_test_has_the_reading_section_deadline_and_never_charges(): void
    {
        $this->makeReadingExam(ExamMode::SKILL_TEST);
        $user = User::factory()->create();

        $res = $this->startAttempt($user, key: 'reading-skill-1')->assertCreated();
        $res->assertJsonPath('data.mode', 'SKILL_TEST');
        $attempt = ExamAttempt::query()->where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertSame(3600, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at)); // exam.section_seconds.READING
        $this->startAttempt($user, key: 'reading-skill-1')->assertOk();
        $this->startAttempt($user, key: 'reading-skill-2', client: self::CLIENT_B)->assertOk()->assertJsonPath('meta.resumed', true);
        $this->assertSame(1, ExamAttempt::count());
    }

    public function test_catalog_filters_by_skill_and_reports_the_reading_feature_and_timer(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'listening-one');
        $this->makeReadingExam(ExamMode::PART_TEST, 'reading-one');
        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/v1/exams?per_page=30')->assertOk()->assertJsonCount(2, 'data');
        $reading = $this->actingAs($user)->getJson('/api/v1/exams?skill=READING')->assertOk();
        $reading->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'reading-one')->assertJsonPath('data.0.question_count', 16)
            ->assertJsonPath('data.0.access', ['allowed' => true, 'reason' => null]);
        $this->actingAs($user)->getJson('/api/v1/exams?skill=LISTENING')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'listening-one');
        $this->actingAs($user)->getJson('/api/v1/exams?skill=WRITING')->assertStatus(422);

        $detail = $this->actingAs($user)->getJson('/api/v1/exams/reading-one')->assertOk();
        $detail->assertJsonPath('data.time_limit_seconds', 3600)->assertJsonPath('data.skill', 'READING');
        $this->assertStringNotContainsString('Reading body text', (string) $detail->getContent());
    }

    // -------------------------------------------------------------------------------------------------------------
    // Autosave, submit, scoring
    // -------------------------------------------------------------------------------------------------------------

    public function test_autosave_then_submit_scores_a_full_reading_attempt(): void
    {
        $this->makeReadingExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $answers = array_map(fn ($n, $v) => $this->answer($n, $v), array_keys($this->allCorrectReading()), $this->allCorrectReading());

        $this->putAnswers($user, $id, array_slice($answers, 0, 8))->assertOk();
        $this->putAnswers($user, $id, array_slice($answers, 8), self::CLIENT_A)->assertOk();
        $this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk()->assertJsonCount(16, 'data.answers');

        $res = $this->submitAttempt($user, $id)->assertOk();
        $res->assertJsonPath('data.score.raw_score', 16)->assertJsonPath('data.score.raw_max', 16)->assertJsonPath('data.attempt.status', 'SUBMITTED');
        $record = ScoringRecord::firstOrFail();
        $this->assertSame('READING', $record->skill->value);
        $this->assertSame(16, $record->raw_max);
        $this->submitAttempt($user, $id)->assertOk()->assertJsonPath('data.score.raw_score', 16);
        $this->assertSame(1, ScoringRecord::count());
    }

    public function test_every_reading_question_type_is_scored_by_its_rules(): void
    {
        $v = $this->verdicts($this->allCorrectReading());
        $this->assertSame(array_fill(1, 16, true), $v, 'case, spacing, punctuation, label case and "not given" spelling are normalized');

        $wrong = $this->verdicts([
            1 => 'FALSE', 2 => 'NO', 3 => 'A', 4 => 'A',  // duplicate selection earns once; 3 = A is a valid key of the group
            5 => 'C', 6 => 'ii', 7 => 'A', 8 => 'C', 9 => 'A', 10 => 'sugar', 11 => 'gate', 12 => 'A', 13 => 'compact',
            14 => 'the wheel turned', 15 => 'turbin', 16 => 'B',
        ]);
        $this->assertSame([1 => false, 2 => false, 3 => true, 4 => false], array_slice($wrong, 0, 4, true), 'choose-N: each accepted option scores once');
        foreach (range(5, 16) as $n) {
            $this->assertFalse($wrong[$n], "question $n");
        }
    }

    public function test_choose_two_is_unordered_and_unanswered_or_over_limit_answers_are_incorrect(): void
    {
        $v = $this->verdicts([3 => 'A', 4 => 'C', 10 => 'much too many words here', 14 => 'one two three']);
        $this->assertTrue($v[3]);
        $this->assertTrue($v[4]);
        $this->assertFalse($v[10], 'over the 2-word limit');
        $this->assertFalse($v[14], 'over the 2-word limit');
        foreach ([1, 2, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16] as $n) {
            $this->assertFalse($v[$n], "unanswered question $n");
        }
    }

    // -------------------------------------------------------------------------------------------------------------
    // Key protection
    // -------------------------------------------------------------------------------------------------------------

    private function assertNoReadingLeak($response, string $where): void
    {
        $forbidden = ['correct_answers', 'accepted_answers', 'explanation', 'explanations', 'transcript', 'is_correct', 'marks_awarded', 'normalized', 'is_primary', 'result', 'raw_score'];
        $walk = function ($node) use (&$walk, $forbidden, $where) {
            if (is_array($node)) {
                foreach ($node as $k => $v) {
                    if (is_string($k) && ! is_bool($v)) {
                        $this->assertNotContains(strtolower($k), $forbidden, "forbidden key '$k' in $where");
                    }
                    $walk($v);
                }
            }
        };
        $walk(array_diff_key((array) $response->json(), ['links' => 1, 'meta' => 1]));
        foreach (['EXPLAIN-R', 'sugar syrup', 'a wheel', 'compacted', 'gatehouse', 'exam-media/', $this->diagram->path] as $secret) {
            $this->assertStringNotContainsString($secret, (string) $response->getContent(), "secret '$secret' leaked by $where");
        }
    }

    public function test_no_in_progress_reading_response_leaks_a_key_an_explanation_or_a_result(): void
    {
        foreach ([ExamMode::SKILL_TEST, ExamMode::PART_TEST] as $kind) {
            $this->questions = [];
            $this->passage = null;
            $this->makeReadingExam($kind, 'leak-'.str_replace('_', '-', strtolower($kind->value)));
            $user = $this->student();
            $start = $this->startAttempt($user, key: 'leak-key-'.$kind->value)->assertCreated();
            $id = $start->json('data.id');
            $this->assertNoReadingLeak($start, "$kind->value start");
            $this->assertStringContainsString('Reading body text', (string) $start->getContent(), 'the passage text itself is served');

            $this->assertNoReadingLeak($this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk(), "$kind->value state");
            $this->assertNoReadingLeak($this->putAnswers($user, $id, [$this->answer(10, 'my guess'), $this->answer(14, 'other')])->assertOk(), "$kind->value save");
            $this->assertNoReadingLeak($this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk(), "$kind->value state after save");
            $this->assertNoReadingLeak($this->actingAs($user)->postJson("/api/v1/attempts/$id/media/{$this->diagram->public_id}/grant", ['client_id' => self::CLIENT_A])->assertOk(), "$kind->value diagram grant");
            $this->assertNoReadingLeak($this->actingAs($user)->getJson('/api/v1/exams?skill=READING')->assertOk(), "$kind->value catalog");
            $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertStatus(409);
            $this->assertSame(0, ScoringRecord::count());
        }
    }

    public function test_results_follow_the_mode_rules_after_submit(): void
    {
        // Skill Test: correctness, keys and explanations (feedback.explanations defaults to true).
        $this->makeReadingExam(ExamMode::SKILL_TEST, 'rule-skill');
        $user = $this->student();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(10, 'syrup'), $this->answer(14, 'nothing')])->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $q = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk()->json('data.review.sections.0.parts.0.items.8.group.questions.0');
        $this->assertTrue($q['result']['is_correct']);
        $this->assertSame(['sugar syrup', 'syrup'], $q['result']['correct_answers']);
        $this->assertSame(['en' => 'EXPLAIN-R10-0'], $q['result']['explanation']);
        $this->assertSame('<p>EXPLAIN-RPASSAGE</p>', $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->json('data.review.sections.0.parts.0.passage.explanation_html'));

        // Part Test: correctness only, no keys or explanations.
        $this->questions = [];
        $this->passage = null;
        $this->makeReadingExam(ExamMode::PART_TEST, 'rule-part');
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(10, 'syrup')])->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $res = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $q = $res->json('data.review.sections.0.parts.0.items.8.group.questions.0');
        $this->assertTrue($q['result']['is_correct']);
        $this->assertArrayNotHasKey('correct_answers', $q['result']);
        $this->assertArrayNotHasKey('explanation', $q['result']);
        $this->assertStringNotContainsString('EXPLAIN-R', (string) $res->getContent());
        $this->assertStringNotContainsString('sugar syrup', (string) $res->getContent());
    }

    // -------------------------------------------------------------------------------------------------------------
    // Passage reuse
    // -------------------------------------------------------------------------------------------------------------

    public function test_one_reading_passage_serves_a_skill_test_and_a_part_test_set_without_duplication(): void
    {
        $this->makeReadingExam(ExamMode::SKILL_TEST, 'shared-skill');
        $this->makeReadingExam(ExamMode::PART_TEST, 'shared-part');
        $this->assertSame(1, Passage::count());
        $this->assertSame(15, QuestionGroup::query()->count());

        $user = $this->student();
        $a = $this->startAttempt($user, 'shared-skill', ExamMode::SKILL_TEST)->assertCreated();
        $b = $this->startAttempt($user, 'shared-part', ExamMode::PART_TEST)->assertCreated();
        $this->assertSame(
            $a->json('data.content.sections.0.parts.0.passage.id'),
            $b->json('data.content.sections.0.parts.0.passage.id'),
        );
        $this->assertSame('<h4>A</h4><p>Reading body text.</p><h4>B</h4><p>More text.</p>', $b->json('data.content.sections.0.parts.0.passage.body'));
        $this->assertSame(1, Passage::count());
        $this->assertNull($b->json('data.content.sections.0.parts.0.passage.audio'));
    }

    public function test_the_served_skills_override_to_listening_only_keeps_reading_out_of_the_catalog_and_start(): void
    {
        $this->makeReadingExam(ExamMode::SKILL_TEST, 'held-back');
        $user = $this->student();
        $this->actingAs($user)->getJson('/api/v1/exams?skill=READING')->assertOk()->assertJsonCount(1, 'data'); // default: Reading is served

        config(['exam.served_skills' => ['LISTENING']]); // what EXAM_SERVED_SKILLS=LISTENING produces
        $this->actingAs($user)->getJson('/api/v1/exams?skill=READING')->assertStatus(422);
        $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($user)->getJson('/api/v1/exams/held-back')->assertNotFound();
        $this->startAttempt($user, 'held-back', ExamMode::SKILL_TEST)->assertNotFound();
    }

    public function test_matching_headings_and_information_accept_an_optional_single_letter_paragraph_only(): void
    {
        $validator = app(QuestionPayloadValidator::class);
        $group = ['schema_version' => 1, 'options' => [['label' => 'i', 'text' => 'One'], ['label' => 'ii', 'text' => 'Two']], 'options_reusable' => false];
        $q = fn (array $payload) => [['payload' => ['schema_version' => 1, 'prompt' => 'Paragraph B'] + $payload, 'answers' => [['value' => 'ii']]]];

        $out = $validator->validate(QuestionType::MATCHING_HEADINGS, $group, $q(['paragraph' => 'B']), true);
        $this->assertSame('B', $out['questions'][0]['payload']['paragraph']);
        $out = $validator->validate(QuestionType::MATCHING_HEADINGS, $group, $q([]), true);
        $this->assertArrayNotHasKey('paragraph', $out['questions'][0]['payload'], 'optional');
        $validator->validate(QuestionType::MATCHING_INFORMATION, $group, $q(['paragraph' => 'C']), true);

        foreach (['b', 'BB', '1', ''] as $bad) {
            try {
                $validator->validate(QuestionType::MATCHING_HEADINGS, $group, $q(['paragraph' => $bad]), true);
                $this->assertSame('', $bad, 'an empty paragraph counts as absent');
            } catch (ValidationException $e) {
                $this->assertArrayHasKey('questions.0.payload.paragraph', $e->errors(), "paragraph '$bad'");
            }
        }
        // Other matching types (Listening MATCHING, sentence endings) do not take it.
        $this->expectException(ValidationException::class);
        $validator->validate(QuestionType::MATCHING_SENTENCE_ENDINGS, $group, $q(['paragraph' => 'B']), true);
    }

    public function test_a_reading_body_keeps_the_leading_strong_paragraph_letter(): void
    {
        $admin = User::factory()->admin()->create();
        $passage = app(QuestionBankService::class)->createPassage([
            'skill' => 'READING', 'module' => 'ACADEMIC', 'title' => 'Letters', 'status' => 'READY', 'source' => 'test', 'confirm_original' => true,
            'body' => '<p><strong>A</strong> First paragraph.</p><p><strong>B</strong> Second <script>x</script>paragraph.</p>',
        ], $admin);

        $this->assertSame('<p><strong>A</strong> First paragraph.</p><p><strong>B</strong> Second paragraph.</p>', $passage->body);
    }
}
