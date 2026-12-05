<?php

namespace Database\Seeders;

use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Enums\MediaKind;
use App\Enums\Role;
use App\Models\ExamSet;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementService;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamPublishService;
use App\Services\QuestionBank\MediaAssetService;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;

/**
 * Local-only sample: one published Listening Practice exam (3 parts, 28 questions, original content that exercises
 * every Listening layout of the player) plus the free trial (3 attempts per skill) for every CUSTOMER
 * without one, so the player can be checked end to end. The audio is a SILENT placeholder MP3 (no encoder or
 * recording is available); replace it in the admin UI. The map is drawn with GD.
 * Idempotent: the exam is built once (version 3 of the sample set, by slug), the trial once per customer.
 */
class ListeningSampleSeeder extends Seeder
{
    public const SLUG = 'sample-listening-practice';

    private const SOURCE = 'Authored by the project team (sample content)';

    public function run(ExamAdminService $exams, ExamPublishService $publisher, QuestionBankService $bank, MediaAssetService $media, EntitlementService $entitlements): void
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
        if ($set === null || (int) $set->currentVersion?->version < 3) {
            $this->buildExam($exams, $publisher, $bank, $media, $admin, $set);
        }
        $this->grantTrials($entitlements);
    }

    private function buildExam(ExamAdminService $exams, ExamPublishService $publisher, QuestionBankService $bank, MediaAssetService $media, User $admin, ?ExamSet $set): void
    {
        $audio = $media->upload($admin, $this->silentMp3(), MediaKind::AUDIO, [
            'source' => self::SOURCE, 'confirm_original' => true, 'duration_ms' => 90_000,
        ]);
        $map = $media->upload($admin, $this->mapPng(), MediaKind::IMAGE, [
            'source' => self::SOURCE, 'confirm_original' => true, 'alt_text' => ['en' => 'Plan of a holiday camp with five numbered gaps'],
        ]);

        $passage = fn (string $title, string $script) => $bank->createPassage([
            'skill' => 'LISTENING', 'module' => 'BOTH', 'title' => $title, 'audio_asset_id' => $audio->public_id,
            'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true, 'transcript' => $script,
        ], $admin);
        $p1 = $passage('Sample Part 1: second-hand bicycles', 'A customer phones a bicycle shop about used bikes, helmets and opening hours. (Silent sample audio.)');
        $p2 = $passage('Sample Part 2: holiday camp', 'A manager describes who looks after each area of a holiday camp, then guides visitors round the site plan. (Silent sample audio.)');
        $p3 = $passage('Sample Part 3: study skills', 'Two students discuss a presentation about language learning. (Silent sample audio.)');

        $base = ['skill' => 'LISTENING', 'module' => 'BOTH', 'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true];
        $q = fn (array $payload, array $answers, ?string $why = null) => [
            'payload' => $payload,
            'answers' => array_map(fn ($v) => ['value' => $v], $answers),
        ] + ($why ? ['explanation' => ['en' => $why]] : []);
        $opts = fn (array $texts) => array_map(fn ($t, $i) => ['label' => chr(65 + $i), 'text' => $t], $texts, array_keys($texts));
        $group = fn ($passageRow, array $attrs) => $bank->createGroup($attrs + $base + ['passage_id' => $passageRow->public_id], $admin);

        // ---- Part 1 -------------------------------------------------------------------------------------------
        $notes = $group($p1, [
            'question_type' => 'NOTE_TABLE_FLOWCHART_COMPLETION', 'title' => 'Phone call about second-hand bicycles',
            'instruction' => 'Complete the notes. Write ONE WORD AND/OR A NUMBER for each answer.',
            'payload' => [
                'max_words' => 1,
                'template' => '<h3>Items</h3><dl>'
                    .'<dt>Road bike</dt><dd><ul><li>[[1]] colour</li><li>aluminium frame</li><li>[[2]] gears</li><li>price: £180</li></ul></dd>'
                    .'<dt>City bike</dt><dd><ul><li>basket made of [[3]]</li><li>in [[4]] condition</li><li>price: £[[5]]</li></ul></dd>'
                    .'<dt>Helmet</dt><dd><ul><li>size: [[6]]</li><li>price: £[[7]]</li></ul></dd></dl>',
            ],
            'questions' => [
                $q([], ['red'], 'The caller describes a red bike.'), $q([], ['21', 'twenty-one']), $q([], ['wicker', 'wood']),
                $q([], ['excellent']), $q([], ['95']), $q([], ['medium']), $q([], ['15']),
            ],
        ]);
        $table = $group($p1, [
            'question_type' => 'NOTE_TABLE_FLOWCHART_COMPLETION', 'title' => 'Shop opening hours',
            'instruction' => 'Complete the table. Write ONE WORD AND/OR A NUMBER for each answer.',
            'payload' => [
                'max_words' => 1,
                'template' => '<table><thead><tr><th></th><th>Opens</th><th>Closes</th></tr></thead><tbody>'
                    .'<tr><th>Weekdays</th><td>[[1]]</td><td>6 pm</td></tr>'
                    .'<tr><th>Saturday</th><td>10 am</td><td>[[2]]</td></tr>'
                    .'<tr><th>Sunday</th><td>[[3]]</td><td>closed</td></tr></tbody></table>',
            ],
            'questions' => [$q([], ['9']), $q([], ['4']), $q([], ['noon', '12'])],
        ]);

        // ---- Part 2 -------------------------------------------------------------------------------------------
        $areas = $opts(['Finance', 'Food', 'Health', "Kids' Counselling", 'Organisation', 'Rooms', 'Sport', 'Trips']);
        $match = $group($p2, [
            'question_type' => 'MATCHING', 'title' => 'Staff responsibilities',
            'instruction' => 'Who is responsible for each area? Choose the correct answer for each person and move it into the gap.',
            'payload' => ['options' => $areas, 'options_reusable' => false, 'items_heading' => 'People', 'options_heading' => 'Staff Responsibilities'],
            'questions' => [
                $q(['prompt' => 'Mary Brown'], ['E']), $q(['prompt' => 'John Stevens'], ['G']), $q(['prompt' => 'Alison Jones'], ['C']),
                $q(['prompt' => 'Tim Smith'], ['H']), $q(['prompt' => 'Jenny James'], ['B']),
            ],
        ]);
        $rooms = $opts(['Cookery room', 'Games room', 'Kitchen', 'Pottery room', 'Sports complex', 'Swimming pool', 'Theatre']);
        $plan = $group($p2, [
            'question_type' => 'PLAN_MAP_DIAGRAM_LABELLING', 'title' => 'Plan of the camp',
            'instruction' => 'Label the map. Choose the correct answer and move it into the gap.',
            'payload' => ['image_asset_id' => $map->public_id, 'options' => $rooms],
            'questions' => [
                $q(['marker' => '1', 'x' => 18, 'y' => 20], ['D']), $q(['marker' => '2', 'x' => 50, 'y' => 20], ['A']),
                $q(['marker' => '3', 'x' => 82, 'y' => 20], ['G']), $q(['marker' => '4', 'x' => 18, 'y' => 80], ['E']),
                $q(['marker' => '5', 'x' => 53, 'y' => 80], ['C']),
            ],
        ]);

        // ---- Part 3 -------------------------------------------------------------------------------------------
        $choice = $group($p3, [
            'question_type' => 'MULTIPLE_CHOICE_SINGLE', 'title' => 'The presentation topic',
            'instruction' => 'Choose the correct letter, A, B or C.', 'payload' => [],
            'questions' => [
                $q(['prompt' => 'What is the main aim of the presentation?', 'options' => $opts(['To compare two courses', 'To explain how memory works', 'To review a textbook'])], ['B']),
                $q(['prompt' => 'Why did the students choose this topic?', 'options' => $opts(['It was suggested by the tutor', 'It links to their reading', 'It is easy to research'])], ['B']),
            ],
        ]);
        $multi = $group($p3, [
            'question_type' => 'MULTIPLE_CHOICE_MULTI', 'title' => 'Useful study habits',
            'instruction' => 'Choose TWO letters, A-E.',
            'payload' => [
                'prompt' => 'Which TWO study habits do the students agree are most useful?',
                'options' => $opts(['Reviewing notes the same day', 'Studying late at night', 'Teaching a friend', 'Highlighting every page', 'Listening to music']),
                'select_count' => 2,
            ],
            'questions' => [$q([], ['A']), $q([], ['C'])],
        ]);
        $bankWords = $opts(['difficult', 'complex', 'original', 'admired', 'easy', 'fundamental']);
        $summary = $group($p3, [
            'question_type' => 'SUMMARY_COMPLETION', 'title' => 'The importance of language',
            'instruction' => 'Complete the summary using the list of words. Choose the correct answer and move it into the gap.',
            'payload' => [
                'word_bank' => $bankWords,
                'template' => '<p>The wheel is one invention that has had a major impact on [[1]] aspects of life, but no impact has been as [[2]] as that of language. Language is very [[3]], yet composed of just a small number of sounds.</p><p>Language appears to be [[4]] to use. However, its sophistication is often overlooked.</p>',
            ],
            'questions' => [$q([], ['F']), $q([], ['D']), $q([], ['B']), $q([], ['E'])],
        ]);

        $part = fn (string $label, $passageRow, array $groups) => [
            'label' => $label, 'passage_id' => $passageRow->public_id,
            'items' => array_map(fn ($g) => ['question_group_id' => $g->public_id], $groups),
        ];
        $body = [
            'allowed_modes' => ['PRACTICE'],
            'sections' => [[
                'skill' => 'LISTENING', 'title' => 'Listening',
                'parts' => [$part('Part 1', $p1, [$notes, $table]), $part('Part 2', $p2, [$match, $plan]), $part('Part 3', $p3, [$choice, $multi, $summary])],
            ]],
        ];

        if ($set === null) {
            $set = $exams->createSet([
                'title' => 'Sample Listening Practice', 'slug' => self::SLUG, 'kind' => 'PRACTICE', 'skill' => 'LISTENING', 'module' => 'ACADEMIC',
            ], $admin);
            $version = $set->versions()->orderBy('version')->firstOrFail();
        } else {
            $version = $exams->createDraftVersion($set, $admin); // the existing published version stays untouched
        }
        $exams->updateVersion($set, $version, $body, $admin);
        $publisher->publish($set, $version->fresh(), $admin);
    }

    /**
     * Free trial for every customer (3 attempts per skill, EntitlementService::grantTrials). The seeder used to give a
     * 30-day PROMO `practice` entitlement that made Practice unlimited: those old local rows (PROMO, metadata.trial,
     * feature `practice`) are revoked here. Never touches a purchase.
     */
    private function grantTrials(EntitlementService $entitlements): void
    {
        UserEntitlement::query()->where('source', EntitlementSource::PROMO->value)->where('status', EntitlementStatus::ACTIVE->value)
            ->where('metadata->trial', true)->whereHas('features', fn ($f) => $f->where('feature_key', 'practice'))
            ->update(['status' => EntitlementStatus::REVOKED->value, 'revoked_at' => now(), 'revoke_reason' => 'Replaced by the per-skill free trial']);

        User::query()->where('role', Role::CUSTOMER->value)->each(fn (User $user) => $entitlements->grantTrials($user));
    }

    /** ~90 s of valid MPEG-1 Layer III frames with empty audio data (decodes as silence). */
    private function silentMp3(): UploadedFile
    {
        $path = tempnam(sys_get_temp_dir(), 'sample-mp3-');
        file_put_contents($path, "ID3\x03\x00\x00\x00\x00\x00\x00".str_repeat("\xFF\xFB\x90\x64".str_repeat("\x00", 413), 3446));

        return new UploadedFile($path, 'sample-section1.mp3', 'audio/mpeg', null, true);
    }

    /** A simple camp plan: outlined rooms, a few printed names, five empty rooms (the numbered gaps sit on them). */
    private function mapPng(): UploadedFile
    {
        $w = 640;
        $h = 380;
        $im = imagecreatetruecolor($w, $h);
        $white = imagecolorallocate($im, 255, 255, 255);
        $black = imagecolorallocate($im, 20, 20, 20);
        $green = imagecolorallocate($im, 214, 235, 214);
        imagefilledrectangle($im, 0, 0, $w, $h, $white);
        imagefilledellipse($im, 320, 190, 90, 60, $green); // central garden
        $rect = function (int $x1, int $y1, int $x2, int $y2, ?string $label = null) use ($im, $black) {
            imagerectangle($im, $x1, $y1, $x2, $y2, $black);
            imagerectangle($im, $x1 + 1, $y1 + 1, $x2 - 1, $y2 - 1, $black);
            if ($label !== null) {
                imagestring($im, 3, $x1 + 8, (int) (($y1 + $y2) / 2) - 6, $label, $black);
            }
        };
        $rect(20, 20, 210, 130);            // gap 1
        $rect(210, 20, 430, 130);           // gap 2
        $rect(430, 20, 620, 130);           // gap 3
        $rect(20, 250, 210, 360);           // gap 4
        $rect(250, 250, 430, 360);          // gap 5 (right of it: toilets)
        $rect(430, 250, 620, 360, 'Toilets');
        $rect(20, 130, 110, 250, 'Reception');
        $rect(510, 130, 620, 250, 'Staff Room');
        $path = tempnam(sys_get_temp_dir(), 'sample-map-');
        imagepng($im, $path);

        return new UploadedFile($path, 'sample-camp-plan.png', 'image/png', null, true);
    }
}
