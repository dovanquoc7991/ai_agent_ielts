<?php

namespace Database\Seeders;

use App\Enums\MediaKind;
use App\Enums\Role;
use App\Models\ExamSet;
use App\Models\MediaAsset;
use App\Models\User;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamPublishService;
use App\Services\QuestionBank\MediaAssetService;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Local-only sample: one published Reading Skill Test exam (Academic, 3 passages, 43 questions, original content) that
 * exercises every Reading question type: true/false/not given, yes/no/not given, single and choose-TWO multiple choice,
 * matching headings, information, features and sentence endings, sentence, summary (with and without a word bank),
 * note/table/flow-chart and short-answer completion, and a labelled diagram (drawn with GD). Passage 3 is 900+ words
 * with lettered paragraphs A-G. Learners start it within their plan's monthly quota (ADR-018).
 * Idempotent: the exam is built once, by slug.
 */
class ReadingSampleSeeder extends Seeder
{
    // The slug predates the SKILL_TEST rename and is kept: the seeder is idempotent by slug.
    public const SLUG = 'sample-reading-practice';

    private const SOURCE = 'Authored by the project team (sample content)';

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
        $this->restoreMissingMedia();

        $set = ExamSet::query()->where('slug', self::SLUG)->first();
        if ($set !== null && $this->isCurrentBuild($set)) {
            return; // an older local build (no `paragraph` on the headings questions) is replaced by a new version
        }

        $diagram = $media->upload($admin, $this->diagramPng(), MediaKind::IMAGE, [
            'source' => self::SOURCE, 'confirm_original' => true,
            'alt_text' => ['en' => 'Cross-section of a tidal barrage with four numbered gaps'],
        ]);

        $passage = fn (string $title, string $body) => $bank->createPassage([
            'skill' => 'READING', 'module' => 'ACADEMIC', 'title' => $title, 'body' => $body,
            'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true,
        ], $admin);
        $p1 = $passage('Sample Passage 1: The return of the urban beekeeper', $this->passageOne());
        $p2 = $passage('Sample Passage 2: Harnessing the tides', $this->passageTwo());
        $p3 = $passage('Sample Passage 3: Trees in the city', $this->passageThree());

        $base = ['skill' => 'READING', 'module' => 'ACADEMIC', 'status' => 'READY', 'source' => self::SOURCE, 'confirm_original' => true];
        $q = fn (array $payload, array $answers, ?string $why = null) => [
            'payload' => $payload,
            'answers' => array_map(fn ($v) => ['value' => $v], $answers),
        ] + ($why ? ['explanation' => ['en' => $why]] : []);
        $opts = fn (array $texts, bool $roman = false) => array_map(
            fn ($t, $i) => ['label' => $roman ? $this->roman($i + 1) : chr(65 + $i), 'text' => $t], $texts, array_keys($texts),
        );
        $group = fn ($passageRow, array $attrs) => $bank->createGroup($attrs + $base + ['passage_id' => $passageRow->public_id], $admin);

        // ---- Passage 1 (questions 1-10) -----------------------------------------------------------------------
        $tfng = $group($p1, [
            'question_type' => 'TRUE_FALSE_NOT_GIVEN', 'title' => 'Statements about urban beekeeping',
            'instruction' => 'Do the following statements agree with the information given in the passage? Choose TRUE, FALSE or NOT GIVEN.',
            'payload' => [],
            'questions' => [
                $q(['statement' => 'The number of hives in cities has grown over the last ten years.'], ['TRUE'], 'The first paragraph says hives have risen sharply in a decade.'),
                $q(['statement' => 'Gardeners in cities use more pesticides than farmers do.'], ['FALSE'], 'Cities use fewer of the pesticides sprayed on farmland.'),
                $q(['statement' => 'Honey from city hives sells for a higher price than country honey.'], ['NOT GIVEN'], 'Prices are never mentioned.'),
                $q(['statement' => 'The taste of city honey differs from one street to another.'], ['TRUE']),
            ],
        ]);
        $sentences = $group($p1, [
            'question_type' => 'SENTENCE_COMPLETION', 'title' => 'Complete the sentences',
            'instruction' => 'Complete the sentences. Write NO MORE THAN TWO WORDS for each answer.',
            'payload' => ['max_words' => 2],
            'questions' => [
                $q(['prompt' => 'Gardeners in cities plant flowers that bloom at ____ times.'], ['different']),
                $q(['prompt' => 'Wild bees cannot be moved or given ____ by a keeper.'], ['sugar syrup', 'syrup']),
                $q(['prompt' => 'Many beginners give up after their first ____.'], ['winter']),
            ],
        ]);
        $choice = $group($p1, [
            'question_type' => 'MULTIPLE_CHOICE_SINGLE', 'title' => 'Choose the correct letter',
            'instruction' => 'Choose the correct letter, A, B or C.', 'payload' => [],
            'questions' => [
                $q(['prompt' => 'What do some conservationists advise people who want to help bees?', 'options' => $opts(['Buy a colony', 'Plant flowers', 'Feed wild bees'])], ['B']),
                $q(['prompt' => 'What did laboratory tests find about city honey?', 'options' => $opts(['It contained too much metal', 'It tasted the same everywhere', 'It met the food limits for metals'])], ['C']),
                $q(['prompt' => 'What do keepers who run training courses warn about?', 'options' => $opts(['Hives need regular care in summer', 'Courses are too expensive', 'Honey cannot be sold'])], ['A']),
            ],
        ]);

        // ---- Passage 2 (questions 11-24) ----------------------------------------------------------------------
        $ynng = $group($p2, [
            'question_type' => 'YES_NO_NOT_GIVEN', 'title' => 'The writer\'s views',
            'instruction' => 'Do the following statements agree with the views of the writer? Choose YES, NO or NOT GIVEN.',
            'payload' => [],
            'questions' => [
                $q(['statement' => 'The timing of the tides makes tidal energy easier to plan than some other sources.'], ['YES']),
                $q(['statement' => 'Tidal power can meet all of a country\'s energy needs.'], ['NO']),
                $q(['statement' => 'Underwater turbines are better than barrages.'], ['NOT GIVEN']),
            ],
        ]);
        $multi = $group($p2, [
            'question_type' => 'MULTIPLE_CHOICE_MULTI', 'title' => 'Problems of barrages',
            'instruction' => 'Choose TWO letters, A-E.',
            'payload' => [
                'prompt' => 'Which TWO problems of tidal barrages does the writer mention?',
                'options' => $opts(['They cover feeding areas of wading birds', 'They produce power only once a day', 'They are very expensive to build', 'They cannot be built in estuaries', 'Their timing cannot be predicted']),
                'select_count' => 2,
            ],
            'questions' => [$q([], ['A']), $q([], ['C'])],
        ]);
        $summary = $group($p2, [
            'question_type' => 'SUMMARY_COMPLETION', 'title' => 'How tidal energy is captured',
            'instruction' => 'Complete the summary. Write NO MORE THAN TWO WORDS for each answer.',
            'payload' => [
                'max_words' => 2,
                'template' => '<p>Early tide mills trapped water behind a [[1]] at high tide. In a modern barrage, water passes through [[2]] twice in each tidal cycle. Some designers prefer underwater turbines, which are placed where [[3]] are strong.</p>',
            ],
            'questions' => [$q([], ['gate', 'a gate']), $q([], ['turbines']), $q([], ['currents'])],
        ]);
        $label = $group($p2, [
            'question_type' => 'DIAGRAM_LABEL_COMPLETION', 'title' => 'Parts of a tidal barrage',
            'instruction' => 'Label the diagram. Write ONE WORD ONLY for each answer.',
            'payload' => ['image_asset_id' => $diagram->public_id, 'max_words' => 1],
            'questions' => [
                $q(['marker' => '1', 'x' => 17, 'y' => 50], ['sea']), $q(['marker' => '2', 'x' => 50, 'y' => 43], ['turbine', 'turbines']),
                $q(['marker' => '3', 'x' => 50, 'y' => 70], ['gate']), $q(['marker' => '4', 'x' => 81, 'y' => 50], ['basin']),
            ],
        ]);
        $short = $group($p2, [
            'question_type' => 'SHORT_ANSWER', 'title' => 'Short answers',
            'instruction' => 'Answer the questions. Write NO MORE THAN TWO WORDS for each answer.',
            'payload' => ['max_words' => 2],
            'questions' => [
                $q(['prompt' => 'What did the earliest tide mills use to turn as the sea retreated?'], ['wheel', 'a wheel']),
                $q(['prompt' => 'What do wading birds feed on that a barrage covers?'], ['mudflats', 'the mudflats']),
            ],
        ]);

        // ---- Passage 3 (questions 25-43) ----------------------------------------------------------------------
        // Matching headings: the headings are the group's `options` (roman labels); each question's prompt names the
        // paragraph; the answer is a heading label. Reusable false: one heading per paragraph.
        $headings = $group($p3, [
            'question_type' => 'MATCHING_HEADINGS', 'title' => 'Headings for paragraphs',
            'instruction' => 'The passage has seven paragraphs, A-G. Choose the correct heading for paragraphs B, C, E and F from the list of headings below.',
            'payload' => [
                'options' => $opts([
                    'The danger of relying on one kind of tree', 'Why trees planted and trees surviving are not the same', 'Measuring the cooling effect of shade',
                    'Reducing the load on drains and sewers', 'Residents help to choose and care for trees', 'Falling budgets in city halls', 'Evidence that trees improve wellbeing',
                ], roman: true),
                'options_reusable' => false, 'items_heading' => 'Paragraphs', 'options_heading' => 'List of Headings',
            ],
            'questions' => [
                $q(['prompt' => 'Paragraph B', 'paragraph' => 'B'], ['iii']), $q(['prompt' => 'Paragraph C', 'paragraph' => 'C'], ['iv']),
                $q(['prompt' => 'Paragraph E', 'paragraph' => 'E'], ['ii']), $q(['prompt' => 'Paragraph F', 'paragraph' => 'F'], ['i']),
            ],
        ]);
        $information = $group($p3, [
            'question_type' => 'MATCHING_INFORMATION', 'title' => 'Which paragraph contains the information?',
            'instruction' => 'Which paragraph contains the following information? You may use any letter more than once.',
            'payload' => [
                'options' => $opts(array_map(fn ($c) => "Paragraph $c", range('A', 'G'))), 'options_reusable' => true, 'items_heading' => 'Information',
            ],
            'questions' => [
                $q(['prompt' => 'a reason why city trees were once cut down'], ['A']),
                $q(['prompt' => 'a warning that wealth may explain some of the findings'], ['D']),
                $q(['prompt' => 'an example of people writing to individual trees'], ['G']),
            ],
        ]);
        $features = $group($p3, [
            'question_type' => 'MATCHING_FEATURES', 'title' => 'Cities and their findings',
            'instruction' => 'Match each statement with the correct city, A-D. You may use any letter more than once.',
            'payload' => [
                'options' => $opts(['Manchester', 'Portland', 'Melbourne', 'A European city (not named)']), 'options_reusable' => true,
                'items_heading' => 'Statements', 'options_heading' => 'Cities',
            ],
            'questions' => [
                $q(['prompt' => 'Shaded pavements were compared with exposed ones on summer afternoons.'], ['A']),
                $q(['prompt' => 'Planting reduced the amount of water entering the sewers.'], ['B']),
                $q(['prompt' => 'Each tree was given an email address.'], ['C']),
            ],
        ]);
        $endings = $group($p3, [
            'question_type' => 'MATCHING_SENTENCE_ENDINGS', 'title' => 'Complete the sentences',
            'instruction' => 'Complete each sentence with the correct ending, A-F, below.',
            'payload' => [
                'options' => $opts([
                    'the conditions in the soil and the street are hostile.', 'they interfered with traffic, cables or snow clearing.',
                    'leaves hold some of the rain and roots let water soak into the soil.', 'they were too expensive for residents to maintain.',
                    'they block the view from windows.', 'their wood was needed for construction.',
                ]),
                'options_reusable' => false, 'items_heading' => 'Sentence beginnings', 'options_heading' => 'Endings',
            ],
            'questions' => [
                $q(['prompt' => 'Early planners removed some trees because'], ['B']),
                $q(['prompt' => 'Trees reduce the strain on sewers because'], ['C']),
                $q(['prompt' => 'Many young city trees die early because'], ['A']),
            ],
        ]);
        $wordBank = $group($p3, [
            'question_type' => 'SUMMARY_COMPLETION', 'title' => 'Choosing species',
            'instruction' => 'Complete the summary using the list of words, A-F, below.',
            'payload' => [
                'word_bank' => $opts(['fast-growing', 'fungal', 'tenth', 'third', 'bacterial', 'slow-growing']),
                'template' => '<p>Cities once planted large numbers of a single [[1]] variety because it was cheap. When a [[2]] disease arrived, thousands of identical trees died. Planners now suggest that no species should make up more than a [[3]] of all the trees.</p>',
            ],
            'questions' => [$q([], ['A']), $q([], ['B']), $q([], ['C'])],
        ]);
        $notes = $group($p3, [
            'question_type' => 'NOTE_TABLE_FLOWCHART_COMPLETION', 'title' => 'Problems for young trees',
            'instruction' => 'Complete the notes. Write ONE WORD ONLY for each answer.',
            'payload' => [
                'max_words' => 1,
                'template' => '<h3>Young city trees</h3><ul><li>The soil is [[1]]</li><li>Roots compete with pipes and foundations</li>'
                    .'<li>In some programmes fewer than [[2]] of saplings survived five years</li><li>Foresters want a named [[3]] for each street</li></ul>',
            ],
            'questions' => [$q([], ['compacted']), $q([], ['half']), $q([], ['person'])],
        ]);

        $part = fn (string $label, $passageRow, array $groups) => [
            'label' => $label, 'passage_id' => $passageRow->public_id,
            'items' => array_map(fn ($g) => ['question_group_id' => $g->public_id], $groups),
        ];
        if ($set === null) {
            $set = $exams->createSet([
                'title' => 'Sample Reading Skill Test', 'slug' => self::SLUG, 'kind' => 'SKILL_TEST', 'skill' => 'READING', 'module' => 'ACADEMIC',
            ], $admin);
            $version = $set->versions()->orderBy('version')->firstOrFail();
        } else {
            // A draft left by an interrupted earlier run is dropped first; the published versions stay untouched.
            foreach ($set->versions()->where('status', 'DRAFT')->get() as $stale) {
                $exams->deleteVersion($set, $stale, $admin);
            }
            $version = $exams->createDraftVersion($set, $admin);
        }
        $exams->updateVersion($set, $version, [
            'allowed_modes' => ['SKILL_TEST'],
            'sections' => [[
                'skill' => 'READING', 'title' => 'Reading',
                'parts' => [
                    $part('Part 1', $p1, [$tfng, $sentences, $choice]),
                    $part('Part 2', $p2, [$ynng, $multi, $summary, $label, $short]),
                    $part('Part 3', $p3, [$headings, $information, $features, $endings, $wordBank, $notes]),
                ],
            ]],
        ], $admin);
        $publisher->publish($set, $version->fresh(), $admin);
    }

    /** The current version has the `paragraph` references of the matching-headings questions and "Part N" part labels. */
    private function isCurrentBuild(ExamSet $set): bool
    {
        $labelsOk = DB::table('exam_parts')->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $set->current_version_id)->where('exam_parts.label', 'not like', 'Part %')->doesntExist();

        return $set->current_version_id !== null && $labelsOk && DB::table('questions')
            ->join('question_groups', 'question_groups.id', '=', 'questions.question_group_id')
            ->join('exam_items', 'exam_items.question_group_id', '=', 'question_groups.id')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $set->current_version_id)->where('question_groups.question_type', 'MATCHING_HEADINGS')
            ->whereNotNull('questions.payload->paragraph')->exists();
    }

    private function roman(int $n): string
    {
        return strtolower(['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][$n]);
    }

    private function passageOne(): string
    {
        return '<p>Keeping bees in cities was once regarded as an eccentric hobby. Today it is a fashionable pastime, and the number of hives on rooftops, balconies and allotments has risen sharply in a decade. Supporters say that urban bees are healthier than their country cousins. Cities offer a long flowering season, because gardeners plant species that bloom at different times, and they use fewer of the pesticides that are sprayed on farmland.</p>'
            .'<p>The picture is not entirely rosy. A survey of one capital city found that the density of hives had grown so quickly that colonies were competing for the same flowers. Wild bees, which cannot be moved or given sugar syrup by a keeper, appeared to be the losers. Some conservationists therefore argue that more hives do not mean more pollination, and they urge would-be keepers to plant flowers instead of buying a colony.</p>'
            .'<p>Honey from the city also attracts attention. Laboratory tests on samples from several districts showed levels of heavy metals well below the limits set for food, despite fears about traffic fumes. The flavour, however, varies from street to street, and beekeepers who sell their honey say that customers value that unpredictability. Training courses are now fully booked months in advance, although the keepers who run them warn that a hive needs attention every week during the summer. Many beginners give up after their first winter, when colonies are most likely to fail.</p>';
    }

    private function passageTwo(): string
    {
        return '<p>The sea rises and falls twice a day in most coastal regions, and in some estuaries the difference between high and low water exceeds ten metres. Engineers have long wanted to capture this predictable movement. The earliest tide mills, built in medieval Europe, trapped water behind a gate at high tide and released it through a wheel as the sea retreated.</p>'
            .'<p>A modern tidal barrage works on the same principle. A wall is built across an estuary with a row of turbines set into it. As the tide comes in, water flows through the turbines and generates electricity; at high tide the gates close and the basin fills; and as the sea falls, the water is released through the turbines a second time. Unlike wind or sunshine, the timing of the tides is known years in advance, which makes the output easy to plan.</p>'
            .'<p>The drawbacks are considerable. A barrage changes the movement of water in the whole estuary, covering the mudflats on which wading birds feed. The cost of construction is very high, and the first projects took decades to repay their investment. For these reasons, some designers favour underwater turbines, which resemble wind turbines and can be placed in channels where currents are strong, leaving the estuary largely unchanged.</p>'
            .'<p>Opinion is divided about the future. One energy analyst has argued that tidal power will never supply more than a small share of national electricity. A second believes that improved turbine designs will bring costs down within twenty years. In my view, the strongest case for the technology is its reliability, although it would be wrong to claim that it can solve the energy problem alone.</p>';
    }

    /** 900+ words in seven lettered paragraphs; each starts with <strong>A</strong> (the paragraph-letter convention). */
    private function passageThree(): string
    {
        $paragraphs = [
            'A' => 'For most of the twentieth century, planners in large cities treated trees as decoration. A street was a channel for vehicles, and any tree that interfered with the flow of traffic, the laying of cables or the clearing of snow was a candidate for removal. Budgets reflected this attitude. Municipal forestry departments were small, poorly funded and often attached to the parks service, so that a tree on a road verge belonged to nobody in particular. When a storm brought down a branch, the usual response was to cut the whole tree rather than to understand why it had failed. It was only in the 1980s, when a handful of researchers began to count what trees actually did for a city, that this indifference started to look expensive as well as careless.',
            'B' => 'The first benefit to be measured was temperature. Dense districts of brick, concrete and asphalt absorb heat during the day and release it slowly after dark, so that the centre of a large city can stay several degrees warmer than the countryside around it. Researchers in Manchester compared streets with and without mature trees on summer afternoons and found that shaded pavements were consistently cooler than exposed ones. The effect came partly from shade and partly from evaporation, since a large tree can release hundreds of litres of water vapour in a single day. The researchers calculated that increasing canopy cover in the city centre by one tenth would hold surface temperatures down during heatwaves, reducing the demand for air conditioning and the number of emergency hospital admissions among elderly residents.',
            'C' => 'A second line of research concerned rain. In a paved city, water that falls on roofs and roads runs straight into drains, and a sudden downpour can overwhelm them within minutes. Leaves intercept part of the rainfall before it reaches the ground, and roots open channels through compacted soil that allow the remainder to soak away. Engineers in Portland, Oregon, who had expected to spend heavily on new underground storage tanks, discovered that planting trees along a set of test streets reduced the volume of water entering the sewers by almost a quarter. The trees were not a complete replacement for pipes, the engineers stressed, but they postponed the need for the most expensive construction by a decade. Similar results were later reported from several other cities with heavy summer storms.',
            'D' => 'Not all of the evidence concerned the physical environment. Psychologists studying residents of housing estates found that people whose windows overlooked trees reported lower levels of stress and recovered more quickly from minor illness than people who faced a wall or a car park. One long study followed several thousand children and concluded that those who grew up on tree-lined streets performed better in tests of attention. Critics pointed out that wealthier districts tend to have more trees, and that income might explain part of the difference. Subsequent studies tried to allow for this, comparing neighbouring streets with similar incomes, and although the size of the effect shrank, it did not disappear. Most researchers now accept that the benefit is real but modest, and that it is greatest for people who spend long hours at home, such as young children, retired people and those who are recovering from illness.',
            'E' => 'Enthusiasm for planting soon ran into practical difficulties. A young tree in a city faces a harsh life: the soil is compacted, roots compete with pipes and foundations, and road salt, dog urine and vandalism all take their toll. In some programmes, fewer than half the saplings survived their first five years, which meant that the early claims about benefits were based on trees that had never matured. Foresters began to argue that the number of trees planted was the wrong measure of success, and that what mattered was the canopy that remained decades later. They called for trees to be given generous underground space, regular watering during their early years and a named person responsible for each street. Several cities have since changed the way that they report their progress, publishing the number of healthy mature trees each year instead of the number of saplings that were planted.',
            'F' => 'The choice of species proved equally important. Many cities had planted large numbers of a single, fast-growing variety because it was cheap and tolerated pollution. This was a gamble. When a fungal disease reached one European city in the 1990s, it killed thousands of identical trees within a few years, and the avenues that had defined whole districts were left bare. Planners now recommend a rule of thumb that no single species should make up more than a tenth of the trees in a city. They also look further ahead, selecting varieties that should cope with the warmer, drier climate expected at the end of the century, even if these are unfamiliar to local people and take longer to reach a useful size.',
            'G' => 'The most recent change has been in who decides. Early programmes were designed by officials and imposed on neighbourhoods, and some residents objected to the loss of parking places or complained about fallen leaves. Cities that have involved residents from the start report better survival rates, partly because neighbours water the trees and report damage. In Melbourne, each tree was given an email address so that citizens could write to report problems; to the surprise of the officials, many people sent messages of affection to individual trees instead. Whether such enthusiasm can be sustained when budgets are cut remains uncertain, but the days when a city tree belonged to nobody seem to be ending.',
        ];

        return implode('', array_map(fn ($letter, $text) => "<p><strong>$letter</strong> $text</p>", array_keys($paragraphs), $paragraphs));
    }

    /**
     * The sample media rows can outlive their files (a wiped storage folder): the exam still loads but the diagram
     * answers 404. Writes the sample file again at the path the rows already point to.
     */
    private function restoreMissingMedia(): void
    {
        $files = ['sample-tidal-barrage.png' => fn () => $this->diagramPng()];
        foreach (MediaAsset::query()->whereIn('original_name', array_keys($files))->get() as $asset) {
            $disk = Storage::disk($asset->disk);
            if ($disk->exists($asset->path)) {
                continue;
            }
            $bytes = (string) file_get_contents($files[$asset->original_name]()->getRealPath());
            $disk->put($asset->path, $bytes);
            $asset->update(['size_bytes' => strlen($bytes), 'sha256' => hash('sha256', $bytes)]);
        }
    }

    /** Cross-section of a tidal barrage: sea, wall with a turbine and a gate, basin. The four gaps sit on empty boxes. */
    private function diagramPng(): UploadedFile
    {
        $w = 640;
        $h = 300;
        $im = imagecreatetruecolor($w, $h);
        $white = imagecolorallocate($im, 255, 255, 255);
        $black = imagecolorallocate($im, 20, 20, 20);
        $blue = imagecolorallocate($im, 214, 228, 245);
        $grey = imagecolorallocate($im, 225, 225, 225);
        imagefilledrectangle($im, 0, 0, $w, $h, $white);
        imagefilledrectangle($im, 20, 60, 220, 240, $blue);
        imagefilledrectangle($im, 420, 60, 620, 240, $blue);
        imagefilledrectangle($im, 270, 40, 370, 260, $grey);
        $box = function (int $x1, int $y1, int $x2, int $y2) use ($im, $black, $white) {
            imagefilledrectangle($im, $x1, $y1, $x2, $y2, $white);
            imagerectangle($im, $x1, $y1, $x2, $y2, $black);
            imagerectangle($im, $x1 + 1, $y1 + 1, $x2 - 1, $y2 - 1, $black);
        };
        $box(70, 125, 170, 175); // gap 1: sea
        $box(290, 110, 350, 150); // gap 2: turbine
        $box(290, 190, 350, 230); // gap 3: gate
        $box(470, 125, 570, 175); // gap 4: basin
        imagestring($im, 4, 190, 10, 'Cross-section of a tidal barrage', $black);
        imagestring($im, 3, 280, 268, 'Estuary wall', $black);
        $path = tempnam(sys_get_temp_dir(), 'sample-barrage-');
        imagepng($im, $path);

        return new UploadedFile($path, 'sample-tidal-barrage.png', 'image/png', null, true);
    }
}
