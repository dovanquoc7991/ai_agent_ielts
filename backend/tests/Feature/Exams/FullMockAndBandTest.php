<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\Skill;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionGroup;
use App\Models\ScoringRecord;
use App\Services\Exams\AttemptStartService;
use Database\Seeders\BandConversionSeeder;
use Illuminate\Support\Facades\Storage;

/**
 * ADR-018: the stored practice band on every scoring record, and an end-to-end Full Mock (Listening + Reading in one
 * attempt): one SKILL record per section skill with its own raw score and band, no OVERALL record.
 */
class FullMockAndBandTest extends AttemptTestCase
{
    /** @var list<Question> */
    private array $listening = [];

    /** @var list<Question> */
    private array $reading = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['exam.served_skills' => ['LISTENING', 'READING']]);
        $this->seed(BandConversionSeeder::class);
    }

    public function test_finalize_stores_the_band_and_the_result_and_history_show_it(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, $this->allCorrect())->assertOk();

        $res = $this->submitAttempt($user, $id)->assertOk();
        $res->assertJsonPath('data.band', 9)
            ->assertJsonPath('data.bands.0.skill', 'LISTENING')->assertJsonPath('data.bands.0.band', 9)
            ->assertJsonPath('data.bands.0.raw_score', 11)->assertJsonPath('data.bands.0.raw_max', 11)
            ->assertJsonPath('data.score.raw_score', 11)->assertJsonPath('data.score.raw_max', 11)->assertJsonMissingPath('data.score.band');
        $record = ScoringRecord::query()->sole();
        $this->assertSame('9.0', $record->band);

        $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk()->assertJsonPath('data.band', 9);
        $this->actingAs($user)->getJson('/api/v1/attempts')->assertOk()
            ->assertJsonPath('data.0.score.band', 9)->assertJsonPath('data.0.score.bands.0.skill', 'LISTENING');
    }

    public function test_an_unanswered_attempt_gets_the_floor_band(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $this->submitAttempt($user, $id)->assertOk()->assertJsonPath('data.band', 0)->assertJsonPath('data.score.raw_score', 0);
    }

    public function test_a_full_mock_is_started_answered_submitted_and_scored_per_skill(): void
    {
        $this->assertContains(ExamMode::FULL_MOCK, AttemptStartService::SUPPORTED_MODES, 'FULL_MOCK starts are enabled by the plans/quota change');
        $this->makeFullMock();
        $user = $this->student();

        $start = $this->startAttempt($user)->assertCreated();
        $start->assertJsonPath('data.mode', 'FULL_MOCK')->assertJsonPath('data.exam.skill', null)
            ->assertJsonCount(2, 'data.content.sections')
            ->assertJsonPath('data.content.sections.0.skill', 'LISTENING')->assertJsonPath('data.content.sections.1.skill', 'READING');
        // numbering restarts per section
        $this->assertSame(1, $start->json('data.content.sections.0.parts.0.items.0.group.questions.0.number'));
        $this->assertSame(1, $start->json('data.content.sections.1.parts.0.items.0.group.questions.0.number'));
        $this->assertNotNull($start->json('data.deadline_at'), 'section timers add up to a hard deadline');
        $id = $start->json('data.id');

        // Listening 3/4 (30/40 -> 7.0), Reading 5/5 (40/40 -> 9.0)
        $answers = [];
        foreach ($this->listening as $i => $q) {
            $answers[] = ['question_id' => $q->public_id, 'client_seq' => 1, 'value' => $i < 3 ? 'answer '.($i + 1) : 'wrong'];
        }
        foreach ($this->reading as $i => $q) {
            $answers[] = ['question_id' => $q->public_id, 'client_seq' => 1, 'value' => 'answer '.($i + 1)];
        }
        $this->putAnswers($user, $id, $answers)->assertOk();

        $res = $this->submitAttempt($user, $id)->assertOk();
        $res->assertJsonPath('data.score.raw_score', 8)->assertJsonPath('data.score.raw_max', 9)
            ->assertJsonPath('data.band', null)
            ->assertJsonPath('data.bands', [
                ['skill' => 'LISTENING', 'raw_score' => 3, 'raw_max' => 4, 'band' => 7],
                ['skill' => 'READING', 'raw_score' => 5, 'raw_max' => 5, 'band' => 9],
            ])
            ->assertJsonCount(2, 'data.review.sections');
        $this->assertTrue($res->json('data.review.sections.1.parts.0.items.0.group.questions.0.result.is_correct'));

        $records = ScoringRecord::query()->orderBy('id')->get();
        $this->assertSame(['LISTENING', 'READING'], $records->map(fn ($r) => $r->skill->value)->all());
        $this->assertSame(['SKILL', 'SKILL'], $records->map(fn ($r) => $r->scope->value)->all());
        $this->assertSame(['7.0', '9.0'], $records->pluck('band')->all());

        $this->actingAs($user)->getJson('/api/v1/attempts')->assertOk()
            ->assertJsonPath('data.0.score.raw_score', 8)->assertJsonPath('data.0.score.band', null)->assertJsonCount(2, 'data.0.score.bands');
    }

    public function test_a_superseded_record_is_ignored_by_the_result(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $this->submitAttempt($user, $id)->assertOk();
        $old = ScoringRecord::query()->sole();
        $old->forceFill(['status' => 'SUPERSEDED'])->save();
        ScoringRecord::create([
            'exam_attempt_id' => $old->exam_attempt_id, 'skill' => Skill::LISTENING, 'scope' => 'SKILL', 'source' => 'EXAMINER',
            'status' => 'VERIFIED', 'supersedes_id' => $old->id, 'raw_score' => 10, 'raw_max' => 11, 'band' => 8.5, 'evaluated_at' => now(),
        ]);

        $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk()
            ->assertJsonPath('data.score.raw_score', 10)->assertJsonPath('data.band', 8.5)->assertJsonCount(1, 'data.bands');
    }

    private function makeFullMock(): ExamSet
    {
        $audio = MediaAsset::factory()->create(['duration_ms' => null]);
        Storage::disk('local')->put($audio->path, str_repeat('A', 4096));
        $listeningPassage = Passage::factory()->listening()->create(['audio_asset_id' => $audio->id, 'frozen_at' => now()]);
        $readingPassage = Passage::factory()->create(['frozen_at' => now()]);
        $listeningGroup = QuestionGroup::factory()->withQuestions(4)->create(['skill' => Skill::LISTENING, 'question_type' => QuestionType::FORM_COMPLETION, 'frozen_at' => now()]);
        $readingGroup = QuestionGroup::factory()->withQuestions(5)->create(['skill' => Skill::READING, 'frozen_at' => now()]);

        $this->set = ExamSet::factory()->create([
            'slug' => 'full-mock-1', 'title' => 'Full mock 1', 'kind' => ExamMode::FULL_MOCK, 'skill' => null, 'module' => Module::ACADEMIC,
            'status' => PublicationStatus::PUBLISHED, 'first_published_at' => now(),
        ]);
        $this->version = ExamVersion::factory()->create([
            'exam_set_id' => $this->set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => [ExamMode::FULL_MOCK->value], 'content_hash' => hash('sha256', 'full-mock-1'),
        ]);
        foreach ([[Skill::LISTENING, $listeningPassage, $listeningGroup], [Skill::READING, $readingPassage, $readingGroup]] as $i => [$skill, $passage, $group]) {
            $section = ExamSection::factory()->create(['exam_version_id' => $this->version->id, 'skill' => $skill, 'position' => $i + 1, 'title' => ucfirst(strtolower($skill->value))]);
            $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => 1, 'label' => 'Part 1', 'passage_id' => $passage->id]);
            $count = $group->questions()->count();
            ExamItem::factory()->create(['exam_part_id' => $part->id, 'position' => 1, 'question_group_id' => $group->id, 'number_start' => 1, 'number_end' => $count]);
            $questions = $group->questions()->orderBy('position')->get()->all();
            $skill === Skill::LISTENING ? $this->listening = $questions : $this->reading = $questions;
        }
        $this->set->update(['current_version_id' => $this->version->id]);

        return $this->set = $this->set->fresh();
    }
}
