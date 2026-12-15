<?php

namespace Database\Seeders;

use App\Enums\MediaKind;
use App\Enums\Role;
use App\Models\ExamSet;
use App\Models\User;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamPublishService;
use App\Services\QuestionBank\MediaAssetService;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Local-only sample: one published Writing Skill Test (Task 1 Academic with a bar chart + Task 2, original prompts), so
 * the Writing workspace can be checked end to end. Every learner is on at least the FREE plan (ADR-018), so no extra
 * entitlement is seeded. The skill timer is the configured Writing default (exam.section_seconds.WRITING, 60 minutes).
 * The chart is a committed PNG (database/seeders/data), drawn from the data in the prompt; no GD is needed to seed it.
 * Idempotent: the exam is built once, by slug; an older local build (no `suggested_minutes`) is replaced by a new version.
 */
class WritingSampleSeeder extends Seeder
{
    public const SLUG = 'sample-writing-practice';

    private const SOURCE = 'Authored by the project team (sample content)';

    private const CHART = __DIR__.'/data/writing_task1_sports_chart.png';

    public function run(ExamAdminService $exams, ExamPublishService $publisher, QuestionBankService $bank, MediaAssetService $media): void
    {
        if (! app()->environment(['local', 'testing'])) {
            return;
        }
        $admin = User::query()->where('role', Role::ADMIN->value)->orderBy('id')->first();
        if ($admin === null) {
            $this->command?->warn('No ADMIN user found; create one first (AdminUserSeeder).');

            return;
        }
        $set = ExamSet::query()->where('slug', self::SLUG)->first();
        if ($set !== null && $this->isCurrentBuild($set)) {
            return;
        }

        $chart = $media->upload($admin, $this->chartFile(), MediaKind::IMAGE, [
            'source' => self::SOURCE, 'confirm_original' => true,
            'alt_text' => ['en' => 'Bar chart of the number of adults, in thousands, taking part in seven major sports in 1997 and 2017'],
        ]);

        // Prompt text is plain: paragraphs are separated by a blank line and **...** marks a bold run.
        $base = ['skill' => 'WRITING', 'module' => 'ACADEMIC', 'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true];
        $task1 = $bank->createGroup($base + [
            'question_type' => 'WRITING_TASK_1_ACADEMIC', 'title' => 'Task 1: adults participating in major sports',
            'payload' => ['min_words' => 150, 'suggested_minutes' => 20, 'image_asset_id' => $chart->public_id],
            'questions' => [['payload' => ['prompt' => "**The chart below shows the number of adults participating in different major sports in one area, in 1997 and 2017.**\n\n**Summarise the information by selecting and reporting the main features, and make comparisons where relevant.**"], 'answers' => []]],
        ], $admin);
        $task2 = $bank->createGroup($base + [
            'question_type' => 'WRITING_TASK_2', 'title' => 'Task 2: the changing world of work',
            'payload' => ['min_words' => 250, 'suggested_minutes' => 40],
            'questions' => [['payload' => ['prompt' => "Write about the following topic:\n\n**The world of work is changing rapidly and employees cannot depend on having the same job or the same working conditions for life.**\n\n**Discuss the possible causes for this rapid change, and suggest ways of preparing people for the world of work in the future.**\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience."], 'answers' => []]],
        ], $admin);

        $body = [
            'allowed_modes' => ['SKILL_TEST'],
            'sections' => [[
                'skill' => 'WRITING', 'title' => 'Writing',
                'parts' => [[
                    'label' => 'Writing',
                    'items' => [['question_group_id' => $task1->public_id], ['question_group_id' => $task2->public_id]],
                ]],
            ]],
        ];

        if ($set === null) {
            $set = $exams->createSet([
                'title' => 'Sample Writing Skill Test', 'slug' => self::SLUG, 'kind' => 'SKILL_TEST', 'skill' => 'WRITING', 'module' => 'ACADEMIC',
            ], $admin);
            $version = $set->versions()->orderBy('version')->firstOrFail();
        } else {
            // A draft left by an interrupted earlier run is dropped first; the published versions stay untouched.
            foreach ($set->versions()->where('status', 'DRAFT')->get() as $stale) {
                $exams->deleteVersion($set, $stale, $admin);
            }
            $version = $exams->createDraftVersion($set, $admin);
        }
        $exams->updateVersion($set, $version, $body, $admin);
        $publisher->publish($set, $version->fresh(), $admin);
    }

    /** The current version's Task 1 carries `suggested_minutes` (older local builds had no chart or minutes hint). */
    private function isCurrentBuild(ExamSet $set): bool
    {
        return $set->current_version_id !== null && DB::table('question_groups')
            ->join('exam_items', 'exam_items.question_group_id', '=', 'question_groups.id')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $set->current_version_id)->where('question_groups.question_type', 'WRITING_TASK_1_ACADEMIC')
            ->whereNotNull('question_groups.payload->suggested_minutes')->exists();
    }

    /** A temporary copy, so the committed PNG is never moved or modified by the upload. */
    private function chartFile(): UploadedFile
    {
        $path = tempnam(sys_get_temp_dir(), 'sample-chart-');
        copy(self::CHART, $path);

        return new UploadedFile($path, 'sample-sports-chart.png', 'image/png', null, true);
    }
}
