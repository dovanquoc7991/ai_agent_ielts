<?php

namespace App\Services\Spelling;

use App\Enums\AttemptStatus;
use App\Enums\SpellCategory;
use App\Enums\SpellMode;
use App\Enums\SpellSessionStatus;
use App\Enums\XpEventType;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\ExamAttempt;
use App\Models\SpellConfusionStat;
use App\Models\SpellItem;
use App\Models\SpellMistake;
use App\Models\SpellPoolEntry;
use App\Models\SpellSession;
use App\Models\User;
use App\Models\UserLearningSetting;
use App\Models\XpLedgerEntry;
use App\Services\Entitlements\PlanService;
use App\Services\Gamification\BadgeService;
use App\Services\Gamification\QuestService;
use App\Services\Gamification\XpService;
use App\Services\Spelling\Generators\AddressGenerator;
use App\Services\Spelling\Generators\AlphabetGenerator;
use App\Services\Spelling\Generators\DateTimeGenerator;
use App\Services\Spelling\Generators\EmailWebGenerator;
use App\Services\Spelling\Generators\NameGenerator;
use App\Services\Spelling\Generators\PhoneGenerator;
use App\Services\Spelling\Generators\SpellGenerator;
use App\Services\Spelling\Generators\WeakSpotGenerator;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * Listening Spelling and Numbers Lab (VT-4, architecture 1.6, 4). The server builds the items from a seed and keeps the
 * answer key in `spell_items.answer_key`; a key reaches the client only as the result of an answered item. Items are scored
 * all-or-nothing like the real test; the diff is feedback. `finish` scores once, logs confusions, updates the summary
 * tables and pays XP once (`lab:{public_id}`). Typed answers are never logged.
 *
 * Audio is browser speech synthesis from the script, so under synthesis the key is derivable from the script: SIMULATION
 * (which promises an unseen key) stays disabled (`vocabulary.lab.simulation_enabled`) until recorded clips exist.
 */
class SpellingService
{
    /** The games of the practice list. */
    private const GAMES = ['ALPHABET', 'NAME', 'PHONE', 'ADDRESS', 'DATE_TIME', 'EMAIL_WEB'];

    public function __construct(private readonly XpService $xp, private readonly PlanService $plans, private readonly SpellingAnswerChecker $checker,
        private readonly QuestService $quests, private readonly BadgeService $badges) {}

    /** @param list<array{kind: string, expected: string, actual: ?string}> $pairs only used by WEAK_SPOTS */
    public function generator(SpellCategory $category, array $pairs = []): SpellGenerator
    {
        return match ($category) {
            SpellCategory::ALPHABET => new AlphabetGenerator,
            SpellCategory::NAME => new NameGenerator,
            SpellCategory::PHONE => new PhoneGenerator,
            SpellCategory::ADDRESS => new AddressGenerator,
            SpellCategory::DATE_TIME => new DateTimeGenerator,
            SpellCategory::EMAIL_WEB => new EmailWebGenerator,
            SpellCategory::WEAK_SPOTS => new WeakSpotGenerator($pairs),
            default => throw ReasonedValidationException::reason('not_available', ['category' => 'This category is not available.']),
        };
    }

    /**
     * @param  array{category: string, level: int, accent: string, item_count?: ?int, mode?: ?string}  $data
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 422 not_available
     */
    public function create(User $user, array $data): array
    {
        $this->plans->assertHasHearts($user);
        $mode = SpellMode::tryFrom((string) ($data['mode'] ?? '')) ?? SpellMode::TRAINING;
        if ($mode === SpellMode::SIMULATION && ! config('vocabulary.lab.simulation_enabled', false)) {
            throw ReasonedValidationException::reason('not_available', ['mode' => 'Simulation mode is not available yet.']);
        }
        $category = SpellCategory::from($data['category']);
        $generator = $this->generator($category, $category === SpellCategory::WEAK_SPOTS ? $this->topPairs($user) : []);
        $count = (int) ($data['item_count'] ?? config('vocabulary.lab.item_count', 10));
        $count = max((int) config('vocabulary.lab.item_count_min', 5), min($count, (int) config('vocabulary.lab.item_count_max', 20)));

        $session = DB::transaction(function () use ($user, $mode, $category, $generator, $count, $data) {
            $seed = random_int(1, 2147483647);
            $level = (int) $data['level'];
            $items = $generator->generate($level, $data['accent'], $seed, $count, $this->pools());
            $now = CarbonImmutable::now();
            $session = SpellSession::query()->create([
                'user_id' => $user->id, 'mode' => $mode, 'category' => $category, 'level' => $level, 'accent' => $data['accent'], 'seed' => $seed,
                'generator_version' => SpellGenerator::VERSION, 'item_count' => count($items), 'status' => SpellSessionStatus::ACTIVE,
                'started_at' => $now, 'expires_at' => $now->addMinutes((int) config('vocabulary.lab.session_ttl_minutes', 60)),
            ]);
            foreach ($items as $i => $item) {
                SpellItem::query()->create(['session_id' => $session->id, 'position' => $i + 1, 'category' => $item['answer_key']['category'],
                    'script' => $item['script'], 'answer_key' => $item['answer_key']]);
            }

            return $session;
        });

        return $this->detail($session->refresh());
    }

    /**
     * Records the answer of one item (TRAINING: and reveals the key). Answering again returns the stored result unchanged.
     *
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 409 session_expired / session_finished
     */
    public function answer(User $user, string $publicId, int $position, string $answer, ?int $plays, ?int $responseMs, bool $assisted = false, bool $retry = false): array
    {
        $this->expireIfDue($user, $publicId);

        return DB::transaction(function () use ($user, $publicId, $position, $answer, $plays, $responseMs, $assisted, $retry) {
            $session = $this->lockOwned($user, $publicId);
            $item = SpellItem::query()->where('session_id', $session->id)->where('position', $position)->first()
                ?? throw ReasonedValidationException::reason('unknown_item', ['position' => 'This item does not exist.']);

            if ($retry && $item->is_correct === false && $this->reveals($session)) { // practice-only second look: checked, never stored, scored or charged
                $this->assertActive($session);
                $check = $this->checker->check($item->answer_key, $answer);

                return ['position' => $item->position, 'recorded' => false, 'correct' => $check['correct'], 'expected' => $check['expected'], 'diff' => $check['diff'],
                    'error_tags' => $check['error_tags'], 'explanation' => $check['explanation'], 'duplicate' => false, 'retry' => true];
            }
            if ($item->is_correct !== null) { // idempotent re-send: the stored answer wins
                return $this->result($session, $item, true);
            }
            $this->assertActive($session);
            $this->plans->assertHasHearts($user);

            $check = $this->checker->check($item->answer_key, $answer);
            if (! $check['correct']) {
                $this->plans->chargeHeart($user, CarbonImmutable::now());
            }
            $item->forceFill([
                'answer_given' => mb_substr($answer, 0, 300), 'is_correct' => $check['correct'], 'diff' => $check['diff'],
                'error_tags' => $check['error_tags'], 'plays' => min(255, max(0, (int) $plays)), 'assisted' => $assisted, 'response_ms' => $responseMs,
            ])->save();
            $this->trackMistake($user, $session, $item, $check['expected'], $check['correct']);

            return $this->result($session, $item, false);
        });
    }

    /** A wrong answer files the item under the learner's mistakes (once per expected text); a right one resolves it. */
    private function trackMistake(User $user, SpellSession $session, SpellItem $item, string $expected, bool $correct): void
    {
        $expected = mb_substr($expected, 0, 190);
        $category = $item->category->value;
        $now = CarbonImmutable::now();
        if ($correct) {
            SpellMistake::query()->where('user_id', $user->id)->where('category', $category)->where('expected', $expected)->whereNull('resolved_at')
                ->update(['resolved_at' => $now]);

            return;
        }
        $mistake = SpellMistake::query()->where('user_id', $user->id)->where('category', $category)->where('expected', $expected)->lockForUpdate()->first();
        if ($mistake) {
            $mistake->forceFill(['miss_count' => $mistake->miss_count + 1, 'last_missed_at' => $now, 'resolved_at' => null])->save();

            return;
        }
        SpellMistake::query()->create(['user_id' => $user->id, 'category' => $category, 'expected' => $expected, 'level' => $session->level,
            'script' => $item->script, 'answer_key' => $item->answer_key, 'last_missed_at' => $now]);
    }

    /**
     * The items the learner still has to get right, newest miss first.
     *
     * @return array{data: list<array<string, mixed>>, count: int}
     */
    public function mistakes(User $user): array
    {
        $rows = SpellMistake::query()->where('user_id', $user->id)->whereNull('resolved_at')->orderByDesc('last_missed_at')->limit(200)->get();

        return ['data' => $rows->map(fn (SpellMistake $m) => ['id' => $m->id, 'category' => $m->category->value, 'level' => $m->level, 'expected' => $m->expected,
            'miss_count' => $m->miss_count, 'last_missed_at' => $m->last_missed_at->toIso8601String()])->all(), 'count' => $rows->count()];
    }

    /** Number of unresolved mistakes (the red badge). */
    public function mistakeCount(User $user): int
    {
        return SpellMistake::query()->where('user_id', $user->id)->whereNull('resolved_at')->count();
    }

    /**
     * Starts a session from the learner's own unresolved mistakes (stored under the WEAK_SPOTS session category: its items keep
     * their own category and the tracked levels stay untouched).
     *
     * @param  array{accent: string, item_count?: ?int}  $data
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 422 no_mistakes
     */
    public function createFromMistakes(User $user, array $data): array
    {
        $this->plans->assertHasHearts($user);
        $count = (int) ($data['item_count'] ?? config('vocabulary.lab.item_count', 10));
        $count = max((int) config('vocabulary.lab.item_count_min', 5), min($count, (int) config('vocabulary.lab.item_count_max', 20)));
        $picked = SpellMistake::query()->where('user_id', $user->id)->whereNull('resolved_at')->orderByDesc('miss_count')->orderByDesc('last_missed_at')->limit($count)->get();
        if ($picked->isEmpty()) {
            throw ReasonedValidationException::reason('no_mistakes', ['category' => 'There are no mistakes to practise.']);
        }

        $session = DB::transaction(function () use ($user, $picked, $data) {
            $now = CarbonImmutable::now();
            $session = SpellSession::query()->create([
                'user_id' => $user->id, 'mode' => SpellMode::TRAINING, 'category' => SpellCategory::WEAK_SPOTS, 'level' => (int) round($picked->avg('level')),
                'accent' => $data['accent'], 'seed' => random_int(1, 2147483647), 'generator_version' => SpellGenerator::VERSION, 'item_count' => $picked->count(),
                'status' => SpellSessionStatus::ACTIVE, 'started_at' => $now, 'expires_at' => $now->addMinutes((int) config('vocabulary.lab.session_ttl_minutes', 60)),
            ]);
            foreach ($picked->shuffle()->values() as $i => $m) {
                SpellItem::query()->create(['session_id' => $session->id, 'position' => $i + 1, 'category' => $m->category, 'script' => $m->script, 'answer_key' => $m->answer_key]);
            }

            return $session;
        });

        return $this->detail($session->refresh());
    }

    /**
     * Scores once, logs confusions, updates stats, levels and XP and closes the session. A second call returns the same summary.
     *
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 409 session_expired
     */
    public function finish(User $user, string $publicId): array
    {
        $this->expireIfDue($user, $publicId);

        return DB::transaction(function () use ($user, $publicId) {
            $session = $this->lockOwned($user, $publicId);
            if ($session->status === SpellSessionStatus::SUBMITTED) {
                return $this->summary($session);
            }
            $this->assertActive($session);

            $items = SpellItem::query()->where('session_id', $session->id)->orderBy('position')->get();
            $answered = $items->whereNotNull('is_correct');
            $correct = $answered->where('is_correct', true)->count();
            $now = CarbonImmutable::now();

            $session->forceFill([
                'status' => SpellSessionStatus::SUBMITTED, 'correct_count' => $correct,
                'score_pct' => $session->item_count > 0 ? (int) round($correct * 100 / $session->item_count) : 0, 'submitted_at' => $now,
            ])->save();

            $this->logConfusions($user, $answered->where('is_correct', false), $now);
            if ($session->category !== SpellCategory::WEAK_SPOTS) { // its items belong to several categories: levels stay untouched
                $this->updateLevel($user, $session, $now);
            }

            $points = $correct * (int) config('vocabulary.xp.lab_item_correct', 2)
                + ($answered->count() === $items->count() ? (int) config('vocabulary.xp.lab_completion_bonus', 5) : 0);
            $this->xp->award($user, XpEventType::LAB_SESSION, $session->public_id, $points, 'lab:'.$session->public_id,
                $day = $now->setTimezone(SrsScheduler::timezone())->startOfDay(), ['lab_sessions' => 1]);
            if ($answered->isNotEmpty()) { // an empty finish earns no quest progress
                $this->quests->record($user, 'spelling', 1, $day, $session->score_pct);
            }
            $this->badges->evaluate($user, 'spelling');

            return $this->summary($session);
        }, 3);
    }

    /** @return array<string, mixed> */
    public function show(User $user, string $publicId): array
    {
        $this->expireIfDue($user, $publicId);

        return $this->detail(SpellSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->firstOrFail());
    }

    public function history(User $user, int $perPage): LengthAwarePaginator
    {
        return SpellSession::query()->where('user_id', $user->id)->orderByDesc('id')->paginate($perPage)->withQueryString();
    }

    /** Scheduled sweep: ACTIVE sessions past their expiry become EXPIRED (access is also checked lazily). */
    public function sweepExpired(): int
    {
        return SpellSession::query()->where('status', SpellSessionStatus::ACTIVE->value)->where('expires_at', '<=', now())
            ->update(['status' => SpellSessionStatus::EXPIRED->value]);
    }

    /** @return array{plan: string, lab_sessions_per_day: ?int, used_today: int, remaining: ?int, resets_at: string} */
    public function quota(User $user): array
    {
        $tier = $this->plans->tierFor($user);
        $limit = config('vocabulary.plans.'.$tier->value.'.lab_sessions_per_day');
        $limit = $limit === null ? null : (int) $limit;
        $start = CarbonImmutable::now(SrsScheduler::timezone())->startOfDay();
        $end = $start->addDay();
        $used = SpellSession::query()->where('user_id', $user->id)->where('started_at', '>=', $start->utc())->where('started_at', '<', $end->utc())->count();

        return ['plan' => $tier->value, 'lab_sessions_per_day' => $limit, 'used_today' => $used,
            'remaining' => $limit === null ? null : max(0, $limit - $used), 'resets_at' => $end->toIso8601String()];
    }

    /**
     * The learner's most frequent confusions, their level per category and the practice parameters to start adaptive practice
     * (`suggested`: WEAK_SPOTS once there is confusion data, else plain ALPHABET practice). @return array<string, mixed>
     */
    public function weakSpots(User $user): array
    {
        $pairs = SpellConfusionStat::query()->where('user_id', $user->id)->orderByDesc('count')->orderByDesc('last_at')->orderBy('expected')->orderBy('actual')
            ->limit((int) config('vocabulary.lab.weak_spots_limit', 10))->get()
            ->map(fn ($s) => ['kind' => $s->kind->value, 'expected' => $s->expected, 'actual' => $s->actual === '' ? null : $s->actual,
                'count' => $s->count, 'last_at' => $s->last_at->toIso8601String()])->all();
        $levels = DB::table('spell_levels')->where('user_id', $user->id)->orderBy('category')->get()
            ->map(fn ($l) => ['category' => $l->category, 'level' => (int) $l->level, 'recent_pct' => (int) $l->recent_pct])->all();

        $levelValues = array_column($levels, 'level');
        $accent = UserLearningSetting::query()->whereKey($user->id)->value('accent') ?: 'en-GB';
        $suggested = ['category' => $pairs === [] ? SpellCategory::ALPHABET->value : SpellCategory::WEAK_SPOTS->value,
            'level' => $levelValues === [] ? 1 : max(1, min(5, (int) round(array_sum($levelValues) / count($levelValues)))),
            'accent' => $accent, 'item_count' => (int) config('vocabulary.lab.item_count', 10), 'adaptive' => $pairs !== []];

        return ['pairs' => $pairs, 'levels' => $levels, 'suggested' => $suggested];
    }

    /** Top confusions that drive adaptive practice, highest count first. @return list<array{kind: string, expected: string, actual: ?string}> */
    private function topPairs(User $user): array
    {
        return SpellConfusionStat::query()->where('user_id', $user->id)->orderByDesc('count')->orderByDesc('last_at')->orderBy('expected')->orderBy('actual')
            ->limit((int) config('vocabulary.lab.weak_pairs_used', 3))->get()
            ->map(fn ($s) => ['kind' => $s->kind->value, 'expected' => $s->expected, 'actual' => $s->actual === '' ? null : $s->actual])->all();
    }

    /**
     * SPL-41: drill advice from the wrong (or unanswered) FORM_COMPLETION questions of the learner's own SUBMITTED attempt. Only a
     * category and level are returned (a link, not an assignment) and never the answers. The category comes from the question
     * prompt keywords (name, phone, address, email/web, date/time), else from the shape of the accepted answer (digits only,
     * 6 or more: PHONE; any digit: ADDRESS). An attempt whose feedback mode is `none` shows no per-question result, so it gets none.
     *
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 409 attempt_not_finished; 404 unknown, foreign or not submitted attempt
     */
    public function recommendations(User $user, string $attemptId): array
    {
        $attempt = ExamAttempt::query()->where('user_id', $user->id)->where('public_id', $attemptId)->firstOrFail();
        if ($attempt->status === AttemptStatus::IN_PROGRESS) {
            throw ApiProblemException::conflict('attempt_not_finished', 'Recommendations are available once the attempt has ended.');
        }
        abort_unless($attempt->status === AttemptStatus::SUBMITTED, 404);
        $head = ['attempt_id' => $attempt->public_id];
        if (($attempt->config_snapshot['feedback']['mode'] ?? 'after_submit') === 'none') {
            return $head + ['form_completion' => null, 'recommendations' => []];
        }

        $rows = DB::table('exam_items')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->join('question_groups', 'question_groups.id', '=', 'exam_items.question_group_id')
            ->join('questions', 'questions.question_group_id', '=', 'question_groups.id')
            ->leftJoin('attempt_answers', fn ($j) => $j->on('attempt_answers.question_id', '=', 'questions.id')->where('attempt_answers.exam_attempt_id', $attempt->id))
            ->where('exam_sections.exam_version_id', $attempt->exam_version_id)->where('question_groups.question_type', 'FORM_COMPLETION')
            ->whereNotNull('exam_items.number_start')
            ->select('questions.id', 'questions.payload', 'attempt_answers.is_correct')->get();
        $primary = DB::table('question_answers')->whereIn('question_id', $rows->pluck('id'))->where('is_primary', true)->pluck('value', 'question_id');
        $levels = DB::table('spell_levels')->where('user_id', $user->id)->pluck('level', 'category');

        $found = [];
        foreach ($rows->filter(fn ($r) => ! $r->is_correct) as $r) {
            $prompt = (string) (json_decode((string) $r->payload, true)['prompt'] ?? '');
            if ($hit = $this->classify($prompt, (string) ($primary[$r->id] ?? ''))) {
                $found[$hit[0]]['missed'] = ($found[$hit[0]]['missed'] ?? 0) + 1;
                $found[$hit[0]]['reason'] ??= $hit[1];
            }
        }
        $out = [];
        foreach ($found as $category => $f) {
            $out[] = ['category' => $category, 'level' => (int) ($levels[$category] ?? 1), 'missed' => $f['missed'], 'reason' => $f['reason']];
        }
        usort($out, fn ($a, $b) => [$b['missed'], $a['category']] <=> [$a['missed'], $b['category']]);

        return $head + ['form_completion' => ['total' => $rows->count(), 'wrong' => $rows->filter(fn ($r) => ! $r->is_correct)->count()], 'recommendations' => $out];
    }

    /** @return ?array{0: string, 1: string} [category, reason: prompt|answer_shape] */
    private function classify(string $prompt, string $answer): ?array
    {
        $p = mb_strtolower($prompt);
        foreach ([
            'EMAIL_WEB' => '/\b(e-?mail|website|web ?site|web|url)\b/', 'PHONE' => '/\b(phone|telephone|mobile|tel|fax)\b/',
            'ADDRESS' => '/\b(address|street|road|avenue|lane|postcode|post code|zip|house|flat)\b/', 'DATE_TIME' => '/\b(date|time|birthday|born|deadline)\b/',
            'NAME' => '/\b(name|surname|family|first)\b/',
        ] as $category => $re) {
            if (preg_match($re, $p)) {
                return [$category, 'prompt'];
            }
        }
        if (preg_match('/^[\d\s\-()+]+$/', $answer) && strlen(preg_replace('/\D/', '', $answer)) >= 6) {
            return ['PHONE', 'answer_shape'];
        }

        return preg_match('/\d/', $answer) ? ['ADDRESS', 'answer_shape'] : null;
    }

    // --- internals ---

    /** @return array<string, list<array{value: string, difficulty: int, locale_tags: list<string>, spoken_hint: ?string}>> */
    private function pools(): array
    {
        $pools = [];
        foreach (SpellPoolEntry::query()->where('enabled', true)->orderBy('id')->get() as $e) {
            $pools[$e->category->value][] = ['value' => $e->value, 'difficulty' => $e->difficulty, 'locale_tags' => $e->locale_tags ?? [], 'spoken_hint' => $e->spoken_hint];
        }

        return $pools;
    }

    private function lockOwned(User $user, string $publicId): SpellSession
    {
        return SpellSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->lockForUpdate()->firstOrFail();
    }

    private function expireIfDue(User $user, string $publicId): void
    {
        SpellSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->where('status', SpellSessionStatus::ACTIVE->value)
            ->where('expires_at', '<=', now())->update(['status' => SpellSessionStatus::EXPIRED->value]);
    }

    private function assertActive(SpellSession $session): void
    {
        if ($session->status === SpellSessionStatus::EXPIRED) {
            throw ApiProblemException::conflict('session_expired', 'This session has expired. Start a new one.');
        }
        if ($session->status === SpellSessionStatus::SUBMITTED) {
            throw ApiProblemException::conflict('session_finished', 'This session is already finished.');
        }
    }

    /** Results are shown at once in TRAINING; SIMULATION keeps them back until the session is submitted. */
    private function reveals(SpellSession $s): bool
    {
        return $s->mode === SpellMode::TRAINING || $s->status === SpellSessionStatus::SUBMITTED;
    }

    private function maxPlays(SpellSession $s): ?int
    {
        return $s->mode === SpellMode::TRAINING ? null : (int) config('vocabulary.lab.simulation_plays.'.$s->level, 1);
    }

    /** @return array<string, mixed> */
    private function result(SpellSession $s, SpellItem $item, bool $duplicate): array
    {
        if (! $this->reveals($s)) {
            return ['position' => $item->position, 'recorded' => true, 'duplicate' => $duplicate];
        }
        $check = $this->checker->check($item->answer_key, (string) $item->answer_given);

        return ['position' => $item->position, 'recorded' => true, 'correct' => (bool) $item->is_correct, 'expected' => $check['expected'], 'diff' => $item->diff,
            'error_tags' => $item->error_tags, 'explanation' => $check['explanation'], 'duplicate' => $duplicate];
    }

    /** @return array<string, mixed> */
    private function head(SpellSession $s): array
    {
        return [
            'id' => $s->public_id, 'mode' => $s->mode->value, 'category' => $s->category->value, 'level' => $s->level, 'accent' => $s->accent,
            'status' => $s->status->value, 'item_count' => $s->item_count, 'correct_count' => $s->correct_count, 'score_pct' => $s->score_pct,
            'audio' => ['kind' => 'synth'], 'started_at' => $s->started_at->toIso8601String(), 'expires_at' => $s->expires_at->toIso8601String(),
            'submitted_at' => $s->submitted_at?->toIso8601String(),
        ];
    }

    /** Session with its items: script and utterances only; the stored result of an answered item comes along when results are revealed. */
    private function detail(SpellSession $s): array
    {
        $models = SpellItem::query()->where('session_id', $s->id)->orderBy('position')->get();
        $items = $models->map(function (SpellItem $i) use ($s) {
            $k = $i->answer_key;
            $row = [
                'position' => $i->position, 'category' => $i->category->value, 'label' => $k['label'], 'input_hint' => $k['input_hint'],
                'max_plays' => $this->maxPlays($s), 'script' => $i->script, 'utterances' => SpokenForms::utterances($i->script),
                'answered' => $i->is_correct !== null,
            ];
            if ($i->is_correct !== null && $this->reveals($s)) {
                $row['result'] = $this->result($s, $i, false);
            }

            return $row;
        })->all();
        $adaptive = $s->category === SpellCategory::WEAK_SPOTS ? ['adaptive' => ['weak_items' => $models->filter(fn ($i) => (bool) ($i->answer_key['weak'] ?? false))->count()]] : [];

        return $this->head($s) + $adaptive + ['items' => $items];
    }

    /** @return array<string, mixed> */
    private function summary(SpellSession $s): array
    {
        $items = SpellItem::query()->where('session_id', $s->id)->orderBy('position')->get();
        $perCategory = $items->groupBy(fn ($i) => $i->category->value)->map(fn ($g, $cat) => [
            'category' => $cat, 'total' => $g->count(), 'correct' => $g->where('is_correct', true)->count(),
            'pct' => (int) round($g->where('is_correct', true)->count() * 100 / max(1, $g->count())),
        ])->values()->all();

        $confusions = DB::table('spell_confusions')->whereIn('session_item_id', $items->pluck('id'))
            ->select('kind', 'expected', 'actual', DB::raw('count(*) as n'))->groupBy('kind', 'expected', 'actual')
            ->orderByDesc('n')->orderBy('expected')->orderBy('actual')->limit(5)->get()
            ->map(fn ($c) => ['kind' => $c->kind, 'expected' => $c->expected, 'actual' => $c->actual, 'count' => (int) $c->n])->all();

        $user = User::query()->findOrFail($s->user_id);
        $results = $items->map(function (SpellItem $i) {
            $check = $this->checker->check($i->answer_key, (string) $i->answer_given);

            return ['position' => $i->position, 'answered' => $i->is_correct !== null, 'correct' => (bool) $i->is_correct, 'expected' => $check['expected'],
                'given' => $i->answer_given, 'diff' => $i->diff, 'error_tags' => $i->error_tags, 'explanation' => $i->is_correct === false ? $check['explanation'] : null,
                'assisted' => (bool) $i->assisted, 'response_ms' => $i->response_ms];
        })->all();

        return $this->head($s) + [
            'answered' => $items->whereNotNull('is_correct')->count(), 'assisted_count' => $items->where('assisted', true)->count(),
            'duration_ms' => (int) $items->sum('response_ms'), 'avg_response_ms' => $this->averageMs($items), 'best_streak' => $this->bestStreak($items),
            'per_category' => $perCategory, 'confusions' => $confusions,
            'xp_awarded' => (int) XpLedgerEntry::query()->where('user_id', $s->user_id)->where('dedupe_key', 'lab:'.$s->public_id)->sum('delta'),
            'xp' => $this->xp->levelInfo($user), 'results' => $results,
        ];
    }

    /** Mean response time over the answered items that have one; null when none. */
    private function averageMs($items): ?int
    {
        $times = $items->whereNotNull('response_ms');

        return $times->isEmpty() ? null : (int) round($times->avg('response_ms'));
    }

    /** Longest run of right answers in position order. */
    private function bestStreak($items): int
    {
        $best = $run = 0;
        foreach ($items as $i) {
            $run = $i->is_correct === true ? $run + 1 : 0;
            $best = max($best, $run);
        }

        return $best;
    }

    /**
     * One row per category (and the weak-spots game) for the practice list.
     *
     * @return array<int, array<string, mixed>>
     */
    public function stats(User $user): array
    {
        $levels = DB::table('spell_levels')->where('user_id', $user->id)->pluck('level', 'category');
        $since = CarbonImmutable::now()->subDays(30);
        $rows = SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)->get();
        $out = [];
        foreach (self::GAMES as $category) {
            $mine = $rows->filter(fn ($s) => $s->category->value === $category);
            $recent = $mine->filter(fn ($s) => $s->submitted_at?->gte($since));
            $out[] = [
                'category' => $category, 'level' => isset($levels[$category]) ? (int) $levels[$category] : null, 'sessions' => $mine->count(),
                'best_score_pct' => $mine->isEmpty() ? null : (int) $mine->max('score_pct'),
                'avg_score_pct_30d' => $recent->isEmpty() ? null : (int) round($recent->avg('score_pct')),
                'last_score_pct' => $mine->isEmpty() ? null : (int) $mine->sortByDesc('submitted_at')->first()->score_pct,
                'last_played_at' => $mine->isEmpty() ? null : $mine->max('submitted_at')->toIso8601String(),
            ];
        }

        return $out;
    }

    /** Append-only log (expected, actual) plus the summary table, in the finish transaction (idempotent because finish is). */
    private function logConfusions(User $user, $wrongItems, CarbonImmutable $now): void
    {
        $counts = [];
        foreach ($wrongItems as $item) {
            foreach ($this->checker->confusions($item->diff ?? [], $item->error_tags ?? []) as $c) {
                DB::table('spell_confusions')->insert(['user_id' => $user->id, 'session_item_id' => $item->id, 'kind' => $c['kind'], 'expected' => $c['expected'],
                    'actual' => $c['actual'], 'category' => $item->category->value, 'occurred_at' => $now]);
                $key = [$c['kind'], $c['expected'], $c['actual'] ?? ''];
                $counts[implode("\0", $key)] = [...$key, ($counts[implode("\0", $key)][3] ?? 0) + 1];
            }
        }
        foreach ($counts as [$kind, $expected, $actual, $n]) {
            $key = ['user_id' => $user->id, 'kind' => $kind, 'expected' => $expected, 'actual' => $actual];
            DB::table('spell_confusion_stats')->insertOrIgnore($key + ['count' => 0, 'last_at' => $now]);
            DB::table('spell_confusion_stats')->where($key)->update(['count' => DB::raw('`count` + '.(int) $n), 'last_at' => $now]);
        }
    }

    /** recent_pct = share correct among the learner's last N answered items of the category; the level moves one step at most. */
    private function updateLevel(User $user, SpellSession $session, CarbonImmutable $now): void
    {
        $window = (int) config('vocabulary.lab.level_window', 10);
        $recent = DB::table('spell_items')->join('spell_sessions', 'spell_sessions.id', '=', 'spell_items.session_id')
            ->where('spell_sessions.user_id', $user->id)->where('spell_sessions.status', SpellSessionStatus::SUBMITTED->value)
            ->where('spell_sessions.category', $session->category->value)->whereNotNull('spell_items.is_correct')
            ->orderByDesc('spell_items.id')->limit($window)->pluck('spell_items.is_correct');
        $pct = $recent->isEmpty() ? 0 : (int) round($recent->filter()->count() * 100 / $recent->count());

        $level = (int) (DB::table('spell_levels')->where('user_id', $user->id)->where('category', $session->category->value)->value('level') ?: $session->level);
        if ($recent->count() >= $window && $session->level === $level) {
            if ($pct >= (int) config('vocabulary.lab.level_up_pct', 80)) {
                $level = min(5, $level + 1);
            } elseif ($pct < (int) config('vocabulary.lab.level_down_pct', 50)) {
                $level = max(1, $level - 1);
            }
        }
        DB::table('spell_levels')->upsert([['user_id' => $user->id, 'category' => $session->category->value, 'level' => $level, 'recent_pct' => $pct, 'updated_at' => $now]],
            ['user_id', 'category'], ['level', 'recent_pct', 'updated_at']);
    }
}
