<?php

namespace App\Services\Games;

use App\Enums\GameDifficulty;
use App\Enums\GameSessionPurpose;
use App\Enums\GameSessionStatus;
use App\Enums\GameSourceKind;
use App\Enums\GameType;
use App\Enums\PlanTier;
use App\Enums\XpEventType;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\GameRound;
use App\Models\GameSession;
use App\Models\User;
use App\Models\UserWord;
use App\Services\Entitlements\PlanService;
use App\Services\Games\Generators\ClozeGenerator;
use App\Services\Games\Generators\MatchPairsGenerator;
use App\Services\Games\Generators\MultipleChoiceGenerator;
use App\Services\Games\Generators\RoundGenerator;
use App\Services\Games\Generators\TypeWordGenerator;
use App\Services\Gamification\BadgeService;
use App\Services\Gamification\QuestService;
use App\Services\Gamification\XpService;
use App\Services\Vocabulary\ReviewService;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Vocabulary games (VOC architecture 1.5, 6). The server builds the rounds from a seed, keeps the answer key in
 * `game_rounds.payload.key` and reveals a key only after that round is answered. `finish` scores from the stored
 * responses; the client never sends a score or XP. Games feed XP and the `times_correct/times_wrong` counters only:
 * they never change box, due date or state of a word, and write no `vocab_reviews` rows (decision VT-3).
 */
class GameService
{
    public function __construct(private readonly GameWordPool $pool, private readonly XpService $xp, private readonly PlanService $plans,
        private readonly QuestService $quests, private readonly BadgeService $badges, private readonly ReviewService $reviews) {}

    public function generator(GameType $game): RoundGenerator
    {
        return match ($game) {
            GameType::MULTIPLE_CHOICE => new MultipleChoiceGenerator,
            GameType::MATCH_PAIRS => new MatchPairsGenerator,
            GameType::TYPE_WORD => new TypeWordGenerator,
            GameType::CLOZE => new ClozeGenerator,
        };
    }

    /**
     * @param  array{game: string, source_kind: string, source_ref?: ?string, difficulty?: ?string, round_count?: ?int}  $data
     * @return array<string, mixed> session with the public part of every round
     *
     * @throws ApiProblemException 422 not_enough_words
     */
    public function create(User $user, array $data, ?bool &$created = null): array
    {
        $created = true;
        if (! empty($data['restore'])) {
            return $this->createRestore($user, $data, $created);
        }
        $this->plans->assertHasHearts($user);
        $game = GameType::from($data['game']);
        $kind = GameSourceKind::from($data['source_kind']);
        $difficulty = GameDifficulty::tryFrom((string) ($data['difficulty'] ?? '')) ?? GameDifficulty::NORMAL;
        $ref = in_array($kind, [GameSourceKind::MY_WORDS, GameSourceKind::REVIEW, GameSourceKind::MISTAKES], true) ? null : ($data['source_ref'] ?? null);
        $isMatch = $game === GameType::MATCH_PAIRS;
        $count = (int) ($data['round_count'] ?? config($isMatch ? 'vocabulary.games.match_rounds' : 'vocabulary.games.round_count'));
        $count = max(1, min($count, (int) config($isMatch ? 'vocabulary.games.match_rounds_max' : 'vocabulary.games.round_count_max')));

        $session = DB::transaction(function () use ($user, $game, $kind, $ref, $difficulty, $count, $isMatch) {
            $seed = random_int(1, 2147483647);
            $generator = $this->generator($game);
            $loaded = $this->pool->load($user, $kind, $ref, $seed);
            $eligible = array_values(array_filter($loaded['words'], fn ($w) => $generator->eligible($w)));
            $min = max((int) config('vocabulary.games.min_words', 6), $isMatch ? (int) config('vocabulary.games.match_pairs', 6) : 0);
            $rounds = count($eligible) < $min ? [] : $generator->rounds($eligible, $loaded['fallback'], new SeededRandom($seed), $difficulty,
                $isMatch ? $count : min($count, count($eligible)));
            if ($rounds === []) {
                throw new ApiProblemException(422, "You need at least {$min} usable words for this game and source.", 'not_enough_words',
                    ['minimum' => $min, 'available' => count($eligible)]);
            }

            return $this->persist($user, $game, $kind, $ref, $difficulty, $seed, $rounds, (int) config('vocabulary.games.session_ttl_minutes', 60));
        });

        return $this->detail($session->refresh());
    }

    /**
     * Heart restore session (HRT-01..06): FREE learners below the daily limit, 8 rounds from the learner's own mistakes, a game type
     * picked at random among those that can run on them (MATCH_PAIRS never: its boards are too large). Never spends a heart.
     * An ACTIVE restore session of the learner is returned instead of a new one ($created = false).
     *
     * @throws ApiProblemException 403 not_applicable; 422 not_needed / restore_cap_reached / no_mistakes
     */
    private function createRestore(User $user, array $data, bool &$created): array
    {
        if ($this->plans->tierFor($user) !== PlanTier::FREE) {
            throw new ApiProblemException(403, 'Heart restoration is only available on the free plan.', 'not_applicable');
        }
        $cfg = (array) config('vocabulary.hearts.restore');
        $difficulty = GameDifficulty::tryFrom((string) ($data['difficulty'] ?? '')) ?? GameDifficulty::NORMAL;

        $session = DB::transaction(function () use ($user, $data, $cfg, $difficulty, &$created) {
            User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            $restore = fn () => GameSession::query()->where('user_id', $user->id)->where('purpose', GameSessionPurpose::HEART_RESTORE->value);
            $restore()->where('status', GameSessionStatus::ACTIVE->value)->where('expires_at', '<=', now())->update(['status' => GameSessionStatus::ABANDONED->value]);

            $hearts = $this->plans->heartQuota($user);
            if ($hearts['remaining'] >= $hearts['daily_limit']) {
                throw new ApiProblemException(422, 'Your hearts are already full.', 'not_needed', ['hearts' => $hearts]);
            }
            $restored = $this->plans->restoredToday($user);
            if ($restored >= (int) $cfg['daily_cap']) {
                throw new ApiProblemException(422, 'You have restored the maximum number of hearts today.', 'restore_cap_reached',
                    ['restored_today' => $restored, 'restore_cap' => (int) $cfg['daily_cap']]);
            }
            $existing = $restore()->where('status', GameSessionStatus::ACTIVE->value)->orderByDesc('id')->first();
            if ($existing !== null) {
                $created = false;

                return $existing;
            }

            $min = (int) $cfg['min_mistakes'];
            $seed = random_int(1, 2147483647);
            $rng = new SeededRandom($seed);
            $loaded = $this->pool->load($user, GameSourceKind::MISTAKES, null, $seed);
            $types = isset($data['game']) ? [GameType::from($data['game'])] : $rng->shuffle([GameType::MULTIPLE_CHOICE, GameType::TYPE_WORD, GameType::CLOZE]);
            foreach ($types as $type) {
                $generator = $this->generator($type);
                $eligible = array_values(array_filter($loaded['words'], fn ($w) => $generator->eligible($w)));
                $rounds = count($eligible) < $min ? [] : $generator->rounds($eligible, $loaded['fallback'], $rng, $difficulty, min((int) $cfg['items'], count($eligible)));
                if (count($rounds) >= $min) {
                    return $this->persist($user, $type, GameSourceKind::MISTAKES, null, $difficulty, $seed, $rounds, (int) $cfg['session_minutes'],
                        ['purpose' => GameSessionPurpose::HEART_RESTORE, 'need_correct' => PlanService::needCorrect(count($rounds))]);
                }
            }

            throw new ApiProblemException(422, "You need at least {$min} words you got wrong before you can restore hearts.", 'no_mistakes', ['minimum' => $min]);
        });

        return $this->detail($session->refresh());
    }

    /** @param list<array{word: ?array<string, mixed>, payload: array<string, mixed>}> $rounds */
    private function persist(User $user, GameType $game, GameSourceKind $kind, ?string $ref, GameDifficulty $difficulty, int $seed, array $rounds, int $ttlMinutes, array $extra = []): GameSession
    {
        $now = CarbonImmutable::now();
        $session = GameSession::query()->create($extra + [
            'user_id' => $user->id, 'game' => $game, 'difficulty' => $difficulty, 'source_kind' => $kind, 'source_ref' => $ref, 'seed' => $seed,
            'status' => GameSessionStatus::ACTIVE, 'round_count' => count($rounds), 'xp_awarded' => 0, 'started_at' => $now,
            'expires_at' => $now->addMinutes($ttlMinutes),
        ]);
        foreach ($rounds as $i => $r) {
            GameRound::query()->create([
                'session_id' => $session->id, 'position' => $i + 1, 'user_word_id' => $r['word']['uw'] ?? null,
                'word_id' => $r['word']['w'] ?? null, 'payload' => $r['payload'],
            ]);
        }

        return $session;
    }

    /**
     * Records the answer of one round and reveals its key. Answering again returns the stored result unchanged.
     *
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 409 session_expired / session_finished
     */
    public function answer(User $user, string $publicId, int $position, mixed $response, ?int $responseMs, bool $skipped = false): array
    {
        $this->abandonIfExpired($user, $publicId);

        return DB::transaction(function () use ($user, $publicId, $position, $response, $responseMs, $skipped) {
            $session = $this->lockOwned($user, $publicId);
            $round = GameRound::query()->where('session_id', $session->id)->where('position', $position)->first()
                ?? throw ReasonedValidationException::reason('unknown_round', ['position' => 'This round does not exist.']);
            $generator = $this->generator($session->game);

            if ($round->is_correct !== null) { // idempotent re-send: the stored answer wins
                return $this->result($generator, $round, $generator->evaluate($round->payload['key'], $round->response['value'] ?? null), true);
            }
            $this->assertActive($session);
            $restore = $session->purpose === GameSessionPurpose::HEART_RESTORE;
            if (! $restore) {
                $this->plans->assertHasHearts($user);
            }

            // Skip: counts as a wrong answer (the key is revealed, a heart is spent) without a response to validate.
            $score = $skipped ? ['correct' => false, 'pairs_correct' => null] : ($generator->evaluate($round->payload['key'], $response)
                ?? throw ReasonedValidationException::reason('invalid_response', ['response' => 'This response does not fit the round.']));
            if (! $score['correct'] && ! $restore) {
                $this->plans->chargeHeart($user, CarbonImmutable::now());
            }
            $round->forceFill(['response' => ['value' => $skipped ? null : $response], 'is_correct' => $score['correct'], 'response_ms' => $responseMs])->save();

            return $this->result($generator, $round, $score, false);
        });
    }

    /**
     * Scores the stored responses once, awards XP once (`game:{public_id}`) and closes the session. A second call returns the
     * same summary without paying again.
     *
     * @return array<string, mixed>
     *
     * @throws ApiProblemException 409 session_expired
     */
    public function finish(User $user, string $publicId): array
    {
        $this->abandonIfExpired($user, $publicId);

        return DB::transaction(function () use ($user, $publicId) {
            $session = $this->lockOwned($user, $publicId);
            if ($session->status === GameSessionStatus::FINISHED) {
                return $this->summary($session);
            }
            $this->assertActive($session);

            $rounds = GameRound::query()->where('session_id', $session->id)->orderBy('position')->get();
            if ($session->purpose === GameSessionPurpose::HEART_RESTORE) {
                return $this->finishRestore($user, $session, $rounds);
            }
            $generator = $this->generator($session->game);
            $answered = $rounds->whereNotNull('is_correct');
            $correct = $answered->where('is_correct', true)->count();

            $good = [];
            $bad = [];
            foreach ($answered as $round) {
                foreach ($generator->outcomes($round) as $o) {
                    if ($o['uw'] !== null) {
                        $o['correct'] ? $good[] = $o['uw'] : $bad[] = $o['uw'];
                    }
                }
            }
            // Counters only: box, due date and state belong to the SRS.
            foreach (['times_correct' => $good, 'times_wrong' => $bad] as $column => $ids) {
                foreach (array_count_values($ids) as $id => $n) {
                    DB::table('user_words')->where('id', $id)->where('user_id', $user->id)->increment($column, $n);
                }
            }

            $this->reviews->applyPractice($user, $this->practiceResults($user, $good, $bad), reward: false);

            $points = $correct * (int) config('vocabulary.xp.game_round_correct', 2)
                + ($answered->count() === $rounds->count() ? (int) config('vocabulary.xp.game_completion_bonus', 5) : 0);
            $now = CarbonImmutable::now();
            $granted = $this->xp->award($user, XpEventType::GAME_ROUND, $session->public_id, $points, 'game:'.$session->public_id,
                $now->setTimezone(SrsScheduler::timezone())->startOfDay(), ['game_rounds' => $answered->count()]);

            if ($answered->isNotEmpty()) { // an empty finish earns no quest progress
                $this->quests->record($user, 'game', 1, $now->setTimezone(SrsScheduler::timezone())->startOfDay(),
                    (int) floor($correct * 100 / max(1, $rounds->count())));
            }
            $session->forceFill([
                'status' => GameSessionStatus::FINISHED, 'correct_count' => $correct,
                'score' => $correct * (int) config('vocabulary.games.points_per_correct', 10),
                'duration_ms' => (int) max(0, $session->started_at->diffInMilliseconds($now, false)),
                'xp_awarded' => $granted, 'finished_at' => $now,
            ])->save();
            $this->badges->evaluate($user, 'game');

            return $this->summary($session);
        }, 3);
    }

    /**
     * Grades a restore session from the stored answers (unanswered = wrong) and awards at most one heart (HRT-04..06). No XP,
     * quest, badge, daily activity or leaderboard rows, and no change to word counters or SRS state (HRT-08/09).
     *
     * @return array<string, mixed>
     */
    private function finishRestore(User $user, GameSession $session, $rounds): array
    {
        $correct = $rounds->where('is_correct', true)->count();
        $awarded = $correct >= (int) $session->need_correct && $this->plans->restoreHeart($user);
        $now = CarbonImmutable::now();
        $session->forceFill([
            'status' => GameSessionStatus::FINISHED, 'correct_count' => $correct, 'hearts_awarded' => $awarded ? 1 : 0,
            'score' => $correct * (int) config('vocabulary.games.points_per_correct', 10), 'xp_awarded' => 0, 'finished_at' => $now,
            'duration_ms' => (int) max(0, $session->started_at->diffInMilliseconds($now, false)),
        ])->save();

        return $this->summary($session);
    }

    /**
     * The words of a finished game as practice results: a word missed in any round needs review, a right one may leave review
     * (the same rules as the flashcard practice, ReviewService::applyPractice). Bank words without an own copy are not listed.
     *
     * @param  list<int>  $good  user_words.id per right word outcome
     * @param  list<int>  $bad  user_words.id per wrong word outcome
     * @return list<array{client_event_id: string, user_word_id: string, correct: bool}>
     */
    private function practiceResults(User $user, array $good, array $bad): array
    {
        $ids = array_values(array_unique([...$good, ...$bad]));
        $publicIds = UserWord::query()->where('user_id', $user->id)->whereIn('id', $ids)->pluck('public_id', 'id');
        $missed = array_flip($bad);

        return $publicIds->map(fn ($public, $id) => ['client_event_id' => (string) Str::ulid(), 'user_word_id' => (string) $public, 'correct' => ! isset($missed[$id])])->values()->all();
    }

    /** Resume / review: public rounds, and the stored result of every answered round. @return array<string, mixed> */
    public function show(User $user, string $publicId): array
    {
        $this->abandonIfExpired($user, $publicId);

        return $this->detail(GameSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->firstOrFail());
    }

    public function history(User $user, int $perPage): LengthAwarePaginator
    {
        return GameSession::query()->where('user_id', $user->id)->orderByDesc('id')->paginate($perPage)->withQueryString();
    }

    /** Scheduled sweep: ACTIVE sessions past their expiry become ABANDONED. Access never depends on it (checked lazily). */
    public function sweepExpired(): int
    {
        return GameSession::query()->where('status', GameSessionStatus::ACTIVE->value)->where('expires_at', '<=', now())
            ->update(['status' => GameSessionStatus::ABANDONED->value]);
    }

    /** Mean response time over the answered rounds that have one; null when none. */
    private function averageMs($rounds): ?int
    {
        $times = $rounds->whereNotNull('response_ms');

        return $times->isEmpty() ? null : (int) round($times->avg('response_ms'));
    }

    /** Longest run of right rounds in position order. */
    private function bestStreak($rounds): int
    {
        $best = $run = 0;
        foreach ($rounds as $r) {
            $run = $r->is_correct === true ? $run + 1 : 0;
            $best = max($best, $run);
        }

        return $best;
    }

    /**
     * One row per game for the practice list: finished sessions, best, 30-day average and last score (correct / rounds, in %).
     *
     * @return list<array<string, mixed>>
     */
    public function stats(User $user): array
    {
        $since = CarbonImmutable::now()->subDays(30);
        $rows = GameSession::query()->where('user_id', $user->id)->where('purpose', GameSessionPurpose::NORMAL->value)->where('status', GameSessionStatus::FINISHED->value)->get();
        $pct = fn (GameSession $s) => $s->round_count > 0 ? (int) round((int) $s->correct_count * 100 / $s->round_count) : 0;
        $out = [];
        foreach (GameType::cases() as $game) {
            $mine = $rows->filter(fn ($s) => $s->game === $game);
            $recent = $mine->filter(fn ($s) => $s->finished_at?->gte($since));
            $last = $mine->sortByDesc('finished_at')->first();
            $out[] = [
                'game' => $game->value, 'sessions' => $mine->count(), 'best_score_pct' => $mine->isEmpty() ? null : (int) $mine->map($pct)->max(),
                'avg_score_pct_30d' => $recent->isEmpty() ? null : (int) round($recent->map($pct)->avg()),
                'last_score_pct' => $last ? $pct($last) : null, 'last_played_at' => $last?->finished_at?->toIso8601String(),
            ];
        }

        return $out;
    }

    /** @return array{plan: string, games_per_day: ?int, used_today: int, remaining: ?int, resets_at: string} */
    public function quota(User $user): array
    {
        $tier = $this->plans->tierFor($user);
        $limit = config('vocabulary.plans.'.$tier->value.'.games_per_day');
        $limit = $limit === null ? null : (int) $limit;
        [$start, $end] = $this->dayWindow();
        $used = GameSession::query()->where('user_id', $user->id)->where('purpose', GameSessionPurpose::NORMAL->value)->where('started_at', '>=', $start)->where('started_at', '<', $end)->count();

        return ['plan' => $tier->value, 'games_per_day' => $limit, 'used_today' => $used,
            'remaining' => $limit === null ? null : max(0, $limit - $used), 'resets_at' => $end->setTimezone(SrsScheduler::timezone())->toIso8601String()];
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} the learner's local day as [start, end) in UTC */
    private function dayWindow(): array
    {
        $start = CarbonImmutable::now(SrsScheduler::timezone())->startOfDay();

        return [$start->utc(), $start->addDay()->utc()];
    }

    private function lockOwned(User $user, string $publicId): GameSession
    {
        return GameSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->lockForUpdate()->firstOrFail();
    }

    /** Lazy expiry (committed on its own, so the refusal that follows cannot roll it back). */
    private function abandonIfExpired(User $user, string $publicId): void
    {
        GameSession::query()->where('user_id', $user->id)->where('public_id', $publicId)->where('status', GameSessionStatus::ACTIVE->value)
            ->where('expires_at', '<=', now())->update(['status' => GameSessionStatus::ABANDONED->value]);
    }

    private function assertActive(GameSession $session): void
    {
        if ($session->status === GameSessionStatus::ABANDONED) {
            throw ApiProblemException::conflict('session_expired', 'This game has expired. Start a new one.');
        }
        if ($session->status === GameSessionStatus::FINISHED) {
            throw ApiProblemException::conflict('session_finished', 'This game is already finished.');
        }
    }

    /** @param array{correct: bool, pairs_correct: ?int}|null $score */
    private function result(RoundGenerator $generator, GameRound $round, ?array $score, bool $duplicate): array
    {
        $reveal = $generator->reveal($round->payload['key']);

        return [
            'position' => $round->position, 'correct' => (bool) $round->is_correct, 'correct_answer' => $reveal['correct_answer'],
            'explanation' => $reveal['explanation'], 'pairs_correct' => $score['pairs_correct'] ?? null, 'duplicate' => $duplicate,
        ];
    }

    /** @return array<string, mixed> */
    private function head(GameSession $s): array
    {
        return [
            'id' => $s->public_id, 'game' => $s->game->value, 'difficulty' => $s->difficulty->value, 'source_kind' => $s->source_kind->value,
            'source_ref' => $s->source_ref, 'status' => $s->status->value, 'round_count' => $s->round_count,
            'started_at' => $s->started_at->toIso8601String(), 'expires_at' => $s->expires_at->toIso8601String(),
            'finished_at' => $s->finished_at?->toIso8601String(),
            'purpose' => $s->purpose->value, 'need_correct' => $s->need_correct,
        ] + ($s->purpose === GameSessionPurpose::HEART_RESTORE ? ['restore' => true] : []);
    }

    /** Session with rounds: prompts and options only; the key of an answered round comes with its stored result. */
    private function detail(GameSession $s): array
    {
        $generator = $this->generator($s->game);
        $rounds = GameRound::query()->where('session_id', $s->id)->orderBy('position')->get()->map(function (GameRound $r) use ($generator) {
            $row = ['position' => $r->position] + $r->payload['public'] + ['answered' => $r->is_correct !== null];
            if ($r->is_correct !== null) {
                $row['result'] = $this->result($generator, $r, $generator->evaluate($r->payload['key'], $r->response['value'] ?? null), false);
            }

            return $row;
        })->all();

        return $this->head($s) + ['rounds' => $rounds];
    }

    /** @return array<string, mixed> */
    private function summary(GameSession $s): array
    {
        $generator = $this->generator($s->game);
        $rounds = GameRound::query()->where('session_id', $s->id)->orderBy('position')->get();
        $missed = [];
        foreach ($rounds->whereNotNull('is_correct') as $r) {
            foreach ($generator->outcomes($r) as $o) {
                if (! $o['correct']) {
                    $missed[] = ['position' => $r->position, 'term' => $o['term']];
                }
            }
        }

        $summary = $this->head($s) + [
            'answered' => $rounds->whereNotNull('is_correct')->count(), 'correct_count' => $s->correct_count,
            'accuracy' => $s->round_count > 0 ? round((int) $s->correct_count / $s->round_count, 4) : null,
            'score' => $s->score, 'duration_ms' => $s->duration_ms, 'avg_response_ms' => $this->averageMs($rounds), 'best_streak' => $this->bestStreak($rounds),
            'missed' => $missed,
        ];
        if ($s->purpose !== GameSessionPurpose::HEART_RESTORE) {
            return $summary + ['xp_awarded' => $s->xp_awarded, 'xp' => $this->xp->levelInfo($s->user ?? User::query()->findOrFail($s->user_id))];
        }

        // A restore session earns no XP: the result is the pass mark and the heart.
        return ['restore' => [
            'passed' => (int) $s->correct_count >= (int) $s->need_correct, 'hearts_awarded' => (int) $s->hearts_awarded,
            'need_correct' => (int) $s->need_correct, 'hearts' => $this->plans->hearts(User::query()->findOrFail($s->user_id)),
        ]] + $summary;
    }
}
