<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Enums\Skill;
use App\Models\ExamSet;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\QuestionGroup;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Admin\AdminTestCase;

/** Shared fixtures for the Sprint 7 tests: private disk faked, admin session, publishable content builders. */
abstract class QuestionBankTestCase extends AdminTestCase
{
    protected const BASE = '/api/v1/admin';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local'); // the private exam media disk
        $this->asAdmin();
    }

    /** Valid-enough MP3 bytes (ID3 header + MPEG frames), detected as audio/mpeg by content sniffing. */
    protected function mp3(int $frames = 8): string
    {
        return "ID3\x03\x00\x00\x00\x00\x00\x00".str_repeat("\xFF\xFB\x90\x64".str_repeat("\x00", 413), $frames);
    }

    protected function audioUpload(string $name = 'section1.mp3'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, $this->mp3());
    }

    /** A Listening passage whose audio file really exists on the private disk. */
    protected function listeningPassage(array $attrs = []): Passage
    {
        $passage = Passage::factory()->listening()->create($attrs);
        Storage::disk('local')->put($passage->audioAsset->path, $this->mp3());

        return $passage;
    }

    protected function diagramAsset(): MediaAsset
    {
        $asset = MediaAsset::factory()->image()->create();
        Storage::disk('local')->put($asset->path, $this->png());

        return $asset;
    }

    /** Group with $questions completion questions, each with one accepted answer. READY, confirmed. */
    protected function readyGroup(array $attrs = [], int $questions = 3): QuestionGroup
    {
        return QuestionGroup::factory()->withQuestions($questions)->create($attrs);
    }

    protected function newSet(array $overrides = []): ExamSet
    {
        $res = $this->postJson(self::BASE.'/exam-sets', $overrides + [
            'title' => 'Reading practice test', 'kind' => 'PART_TEST', 'skill' => 'READING', 'module' => 'ACADEMIC',
        ])->assertCreated();

        return ExamSet::query()->where('public_id', $res->json('data.id'))->firstOrFail();
    }

    /**
     * Composition body: one Reading section with one part bound to $passage holding the given groups.
     *
     * @param  list<QuestionGroup>  $groups
     */
    protected function readingSections(Passage $passage, array $groups): array
    {
        return [[
            'skill' => 'READING', 'title' => 'Reading',
            'parts' => [[
                'label' => 'Passage 1', 'passage_id' => $passage->public_id,
                'items' => array_map(fn ($g) => ['question_group_id' => $g->public_id], $groups),
            ]],
        ]];
    }

    protected function putVersion(ExamSet $set, array $body, int $version = 1)
    {
        return $this->putJson(self::BASE."/exam-sets/{$set->public_id}/versions/$version", $body);
    }

    protected function publish(ExamSet $set, int $version = 1)
    {
        return $this->postJson(self::BASE."/exam-sets/{$set->public_id}/versions/$version/publish");
    }

    /** A set with a composed, publishable version 1 (Reading passage + one group of 3 questions). */
    protected function publishableSet(?Passage $passage = null, ?QuestionGroup $group = null): ExamSet
    {
        $passage ??= Passage::factory()->create();
        $group ??= $this->readyGroup();
        $set = $this->newSet();
        $this->putVersion($set, ['allowed_modes' => ['SKILL_TEST', 'PART_TEST'], 'sections' => $this->readingSections($passage, [$group])])->assertOk();

        return $set;
    }

    /**
     * A valid create body for every question type (admin API shape). $imageId is the public id of an image asset.
     *
     * @return array<string, mixed>
     */
    protected function groupBody(QuestionType $type, ?string $imageId = null, array $over = []): array
    {
        $ab = [['label' => 'A', 'text' => 'Alpha'], ['label' => 'B', 'text' => 'Beta'], ['label' => 'C', 'text' => 'Gamma']];
        $q = fn (array $payload, array $answers = [], array $extra = []) => ['payload' => $payload, 'answers' => array_map(fn ($v) => ['value' => $v], $answers)] + $extra;

        [$payload, $questions] = match ($type) {
            QuestionType::MULTIPLE_CHOICE_SINGLE => [[], [$q(['prompt' => 'Which is first?', 'options' => $ab], ['B']), $q(['prompt' => 'Which is last?', 'options' => $ab], ['C'])]],
            QuestionType::MULTIPLE_CHOICE_MULTI => [
                ['prompt' => 'Choose TWO letters.', 'options' => [...$ab, ['label' => 'D', 'text' => 'Delta'], ['label' => 'E', 'text' => 'Epsilon']], 'select_count' => 2],
                [$q([], ['A']), $q([], ['C'])],
            ],
            QuestionType::TRUE_FALSE_NOT_GIVEN => [[], [$q(['statement' => 'Tea is grown in cold places.'], ['TRUE']), $q(['statement' => 'Tea is always green.'], ['not given'])]],
            QuestionType::YES_NO_NOT_GIVEN => [[], [$q(['statement' => 'The writer likes tea.'], ['YES']), $q(['statement' => 'The writer dislikes coffee.'], ['No'])]],
            QuestionType::MATCHING_HEADINGS, QuestionType::MATCHING_INFORMATION, QuestionType::MATCHING_FEATURES,
            QuestionType::MATCHING_SENTENCE_ENDINGS, QuestionType::MATCHING => [
                ['options' => [['label' => 'i', 'text' => 'First'], ['label' => 'ii', 'text' => 'Second'], ['label' => 'iii', 'text' => 'Third']], 'options_reusable' => false],
                [$q(['prompt' => 'Paragraph A'], ['ii']), $q(['prompt' => 'Paragraph B'], ['i'])],
            ],
            QuestionType::SENTENCE_COMPLETION, QuestionType::SHORT_ANSWER, QuestionType::FORM_COMPLETION => [
                ['max_words' => 2],
                [$q(['prompt' => 'The museum opens at ____.'], ['nine', '9 am']), $q(['prompt' => 'It is closed on ____.'], ['Mondays'])],
            ],
            QuestionType::SUMMARY_COMPLETION, QuestionType::NOTE_TABLE_FLOWCHART_COMPLETION => [
                ['max_words' => 1, 'template' => 'Tea is grown in [[1]] and drunk in [[2]].'],
                [$q([], ['Asia']), $q([], ['Europe'])],
            ],
            QuestionType::DIAGRAM_LABEL_COMPLETION, QuestionType::PLAN_MAP_DIAGRAM_LABELLING => [
                ['image_asset_id' => $imageId, 'max_words' => 2],
                [$q(['prompt' => 'Reception', 'marker' => '1'], ['front desk']), $q(['marker' => '2'], ['cafe'])],
            ],
            QuestionType::WRITING_TASK_1_ACADEMIC, QuestionType::WRITING_TASK_1_GENERAL, QuestionType::WRITING_TASK_2 => [
                ['min_words' => 150] + ($type === QuestionType::WRITING_TASK_1_ACADEMIC ? ['image_asset_id' => $imageId] : []),
                [$q(['prompt' => 'Write about the chart.'])],
            ],
            QuestionType::SPEAKING_PART_1, QuestionType::SPEAKING_PART_3 => [
                ['topic' => 'Hometown'],
                [$q(['prompt' => 'Where are you from?']), $q(['prompt' => 'What do you like about it?'])],
            ],
            QuestionType::SPEAKING_PART_2 => [
                ['topic' => 'A person'],
                [$q(['prompt' => 'Describe a teacher.', 'bullets' => ['who', 'why'], 'prep_seconds' => 60, 'response_seconds' => 120])],
            ],
        };

        return $over + [
            'skill' => $type->skills()[0]->value, 'module' => 'BOTH', 'question_type' => $type->value,
            'title' => 'Sample '.$type->value, 'instruction' => 'Answer the questions.', 'payload' => $payload,
            'status' => 'READY', 'source' => 'Authored by the content team', 'confirm_original' => true,
            'questions' => $questions,
        ];
    }

    protected function skillOf(QuestionType $type): Skill
    {
        return $type->skills()[0];
    }
}
