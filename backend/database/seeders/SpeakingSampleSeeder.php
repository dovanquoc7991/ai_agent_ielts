<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\ExamSet;
use App\Models\User;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamPublishService;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Local-only sample: one published Speaking Skill Test (Part 1 personal questions, Part 2 cue card with a minute of
 * preparation and up to two minutes of talk, Part 3 discussion; original content) so the recording workspace can be
 * checked end to end. Serving Speaking needs EXAM_SERVED_SKILLS to include SPEAKING. Not wired into DatabaseSeeder.
 * Idempotent: built once by slug; an older local build (Part 2 without `prep_seconds`) is replaced by a new version.
 */
class SpeakingSampleSeeder extends Seeder
{
    public const SLUG = 'sample-speaking-practice';

    private const SOURCE = 'Authored by the project team (sample content)';

    public function run(ExamAdminService $exams, ExamPublishService $publisher, QuestionBankService $bank): void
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

        $base = ['skill' => 'SPEAKING', 'module' => 'BOTH', 'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true];
        $ask = fn (string $prompt, int $seconds) => ['payload' => ['prompt' => $prompt, 'response_seconds' => $seconds], 'answers' => []];

        $part1 = $bank->createGroup($base + [
            'question_type' => 'SPEAKING_PART_1', 'title' => 'Part 1: home and free time', 'payload' => ['topic' => 'Home and free time'],
            'questions' => [
                $ask('Where do you live at the moment, and what do you like most about the area?', 60),
                $ask('Do you prefer spending your evenings at home or going out? Why?', 60),
                $ask('What do you usually do on weekends?', 60),
                $ask('Is there a hobby you would like to take up in the future?', 60),
            ],
        ], $admin);
        $part2 = $bank->createGroup($base + [
            'question_type' => 'SPEAKING_PART_2', 'title' => 'Part 2: a helpful person', 'payload' => ['topic' => 'A person who helped you'],
            'questions' => [['payload' => [
                'prompt' => 'Describe a person who once helped you to learn something new.',
                'bullets' => ['who this person is', 'what they helped you to learn', 'how they helped you', 'and explain how you felt about their help'],
                'prep_seconds' => 60, 'response_seconds' => 120,
            ], 'answers' => []]],
        ], $admin);
        $part3 = $bank->createGroup($base + [
            'question_type' => 'SPEAKING_PART_3', 'title' => 'Part 3: learning from others', 'payload' => ['topic' => 'Learning from others'],
            'questions' => [
                $ask('Why do some people learn better from a teacher than from books or videos?', 90),
                $ask('How has technology changed the way people learn new skills?', 90),
                $ask('Do you think older people find it harder to learn new things? Why, or why not?', 90),
            ],
        ], $admin);

        $body = [
            'allowed_modes' => ['SKILL_TEST'],
            'sections' => [[
                'skill' => 'SPEAKING', 'title' => 'Speaking',
                'parts' => [
                    ['label' => 'Part 1', 'items' => [['question_group_id' => $part1->public_id]]],
                    ['label' => 'Part 2', 'items' => [['question_group_id' => $part2->public_id]]],
                    ['label' => 'Part 3', 'items' => [['question_group_id' => $part3->public_id]]],
                ],
            ]],
        ];

        if ($set === null) {
            $set = $exams->createSet([
                'title' => 'Sample Speaking Skill Test', 'slug' => self::SLUG, 'kind' => 'SKILL_TEST', 'skill' => 'SPEAKING', 'module' => 'BOTH',
            ], $admin);
            $version = $set->versions()->orderBy('version')->firstOrFail();
        } else {
            foreach ($set->versions()->where('status', 'DRAFT')->get() as $stale) {
                $exams->deleteVersion($set, $stale, $admin);
            }
            $version = $exams->createDraftVersion($set, $admin);
        }
        $exams->updateVersion($set, $version, $body, $admin);
        $publisher->publish($set, $version->fresh(), $admin);
    }

    /** The current version's Part 2 carries `prep_seconds` (older local builds did not). */
    private function isCurrentBuild(ExamSet $set): bool
    {
        return $set->current_version_id !== null && DB::table('questions')
            ->join('question_groups', 'question_groups.id', '=', 'questions.question_group_id')
            ->join('exam_items', 'exam_items.question_group_id', '=', 'question_groups.id')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $set->current_version_id)->where('question_groups.question_type', 'SPEAKING_PART_2')
            ->whereNotNull('questions.payload->prep_seconds')->exists();
    }
}
