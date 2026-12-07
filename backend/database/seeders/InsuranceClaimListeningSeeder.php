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

/**
 * Local-only: one published Listening Practice exam (1 part, 10 questions) built on a real recording that is NOT in
 * the repository. Put the MP3 at storage/app/seed-audio/63P1-InsuranceClaimForm.mp3 (git-ignored) first.
 * The questions are invented placeholders on the recording's topic, so their answers do not match the audio.
 * The service layer is called directly, so PHP's upload_max_filesize does not apply. Idempotent by slug.
 *
 *   php artisan db:seed --class=InsuranceClaimListeningSeeder
 */
class InsuranceClaimListeningSeeder extends Seeder
{
    public const SLUG = 'insurance-claim-listening-practice';

    private const AUDIO = 'seed-audio/63P1-InsuranceClaimForm.mp3';

    private const SOURCE = 'Local test recording; placeholder questions authored by the project team';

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
        if (ExamSet::query()->where('slug', self::SLUG)->exists()) {
            $this->command?->info('The insurance claim Listening exam already exists; nothing to do.');

            return;
        }
        $path = storage_path('app/'.self::AUDIO);
        if (! is_file($path)) {
            $this->command?->warn("Audio not found at {$path}; copy the MP3 there first.");

            return;
        }

        $audio = $media->upload($admin, new UploadedFile($path, '63P1-InsuranceClaimForm.mp3', 'audio/mpeg', null, true), MediaKind::AUDIO, [
            'source' => self::SOURCE, 'confirm_original' => true, 'duration_ms' => 427_233,
        ]);
        $passage = $bank->createPassage([
            'skill' => 'LISTENING', 'module' => 'BOTH', 'title' => 'Part 1: Insurance claim form', 'audio_asset_id' => $audio->public_id,
            'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true,
            'transcript' => 'A customer phones an insurance company to make a claim. (Placeholder questions: the answers are invented and do not match the recording.)',
        ], $admin);

        $base = ['skill' => 'LISTENING', 'module' => 'BOTH', 'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true, 'passage_id' => $passage->public_id];
        $q = fn (array $payload, array $answers) => ['payload' => $payload, 'answers' => array_map(fn ($v) => ['value' => $v], $answers)];
        $opts = fn (array $texts) => array_map(fn ($t, $i) => ['label' => chr(65 + $i), 'text' => $t], $texts, array_keys($texts));

        $form = $bank->createGroup($base + [
            'question_type' => 'FORM_COMPLETION', 'title' => 'Insurance claim form',
            'instruction' => 'Complete the form. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.',
            'payload' => [
                'max_words' => 2,
                'template' => '<h3>Insurance Claim Form</h3><dl>'
                    .'<dt>Policy number</dt><dd>[[1]]</dd>'
                    .'<dt>Surname</dt><dd>[[2]]</dd>'
                    .'<dt>Date of incident</dt><dd>[[3]]</dd>'
                    .'<dt>Item lost</dt><dd>a [[4]]</dd>'
                    .'<dt>Estimated value</dt><dd>£[[5]]</dd>'
                    .'<dt>Contact address</dt><dd>14 [[6]] Road</dd></dl>',
            ],
            'questions' => [
                $q([], ['TR4592']), $q([], ['Hartley']), $q([], ['12 March', 'March 12', '12th March']),
                $q([], ['laptop', 'laptop computer']), $q([], ['850']), $q([], ['Station']),
            ],
        ], $admin);

        $choice = $bank->createGroup($base + [
            'question_type' => 'MULTIPLE_CHOICE_SINGLE', 'title' => 'Details of the claim',
            'instruction' => 'Choose the correct letter, A, B or C.', 'payload' => [],
            'questions' => [
                $q(['prompt' => 'Where did the loss happen?', 'options' => $opts(['On a train', 'At a hotel', 'In a car park'])], ['A']),
                $q(['prompt' => 'How was the loss first reported?', 'options' => $opts(['Online', 'To the police', 'To a station officer'])], ['C']),
                $q(['prompt' => 'Which document must the caller send?', 'options' => $opts(['A receipt', 'A photograph', 'A bank statement'])], ['A']),
                $q(['prompt' => 'When should the payment arrive?', 'options' => $opts(['Within 5 days', 'Within 10 working days', 'At the end of the month'])], ['B']),
            ],
        ], $admin);

        $set = $exams->createSet([
            'title' => 'Insurance Claim — Listening Practice', 'slug' => self::SLUG, 'kind' => 'PRACTICE', 'skill' => 'LISTENING', 'module' => 'ACADEMIC',
        ], $admin);
        $version = $set->versions()->orderBy('version')->firstOrFail();
        $exams->updateVersion($set, $version, [
            'allowed_modes' => ['PRACTICE'],
            'sections' => [[
                'skill' => 'LISTENING', 'title' => 'Listening',
                'parts' => [[
                    'label' => 'Part 1', 'passage_id' => $passage->public_id,
                    'items' => [['question_group_id' => $form->public_id], ['question_group_id' => $choice->public_id]],
                ]],
            ]],
        ], $admin);
        $publisher->publish($set, $version->fresh(), $admin);

        $this->command?->info('Published "Insurance Claim — Listening Practice" (/dashboard/exams/'.self::SLUG.').');
    }
}
