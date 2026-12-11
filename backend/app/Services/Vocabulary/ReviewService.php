<?php

namespace App\Services\Vocabulary;

use App\Enums\UserWordState;
use App\Enums\VocabRating;
use App\Enums\VocabReviewSource;
use App\Enums\VocabWordStatus;
use App\Enums\XpEventType;
use App\Exceptions\ApiProblemException;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Models\VocabWord;
use App\Services\Entitlements\PlanService;
use App\Services\Gamification\BadgeService;
use App\Services\Gamification\QuestService;
use App\Services\Gamification\XpService;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Daily review queue and review submission (VOCABULARY_ARCHITECTURE 2.4, 2.5). The queue is re-queried on every call
 * (no server session); the log `vocab_reviews` is append-only. Learner vocabulary and ratings are never logged.
 */
class ReviewService
{
    /** Topic interleave factor inside one due date (deterministic: id % k). */
    private const INTERLEAVE = 3;

    public function __construct(private readonly SrsScheduler $scheduler, private readonly UserWordService $words, private readonly XpService $xp,
        private readonly QuestService $quests, private readonly BadgeService $badges, private readonly PlanService $plans) {}

    public function today(?CarbonImmutable $now = null): CarbonImmutable
    {
        return ($now ?? CarbonImmutable::now())->setTimezone(SrsScheduler::timezone())->startOfDay();
    }

    /**
     * Due reviews first (oldest due date first), then new cards within today's allowance.
     *
     * @return array{cards: array<int, array<string, mixed>>, counts: array<string, int>, has_more: bool, next_offset: ?int}
     */
    public function queue(User $user, int $limit, int $offset): array
    {
        $today = $this->today();
        $counts = $this->counts($user, $today);
        $settings = $this->words->settings($user);

        $due = $this->dueIds($user, $today);
        $new = $counts['new_available'] > 0
            ? UserWord::query()->where('user_id', $user->id)->where('suspended', false)->where('state', UserWordState::NEW->value)
                ->orderBy('id')->limit($counts['new_available'])->pluck('id')->all()
            : [];
        $all = array_merge($due, $new);
        $pageIds = array_slice($all, $offset, $limit);

        $rows = UserWord::query()->whereIn('id', $pageIds)->with(['word.senses'])->get()->keyBy('id');
        $cards = [];
        foreach ($pageIds as $id) {
            $cards[] = $this->card($rows[$id], $settings->accent);
        }
        $end = $offset + count($pageIds);

        return [
            'cards' => $cards,
            'counts' => $counts,
            'has_more' => $end < count($all),
            'next_offset' => $end < count($all) ? $end : null,
        ];
    }

    /**
     * Counts for the home/queue header. `due` = all due reviews (suspended excluded); `new_available` = new cards the
     * learner may still start today (allowance left, bounded by the NEW cards that exist).
     *
     * @return array{due: int, new_available: int, new_today: int, reviewed_today: int, goal: int}
     */
    public function counts(User $user, CarbonImmutable $today): array
    {
        $goal = (int) $this->words->settings($user)->daily_new_cards;
        $day = $today->toDateString();
        $log = VocabReview::query()->where('user_id', $user->id)->where('day_key', $day)->where('source', VocabReviewSource::SRS->value);
        $newToday = (clone $log)->where('box_before', 0)->count();
        $reviewedToday = (clone $log)->count();
        $due = UserWord::query()->where('user_id', $user->id)->where('suspended', false)->whereNotNull('due_on')->where('due_on', '<=', $day)->count();
        $allowance = max(0, $goal - $newToday);
        $newExisting = $allowance === 0 ? 0 : min($allowance, UserWord::query()->where('user_id', $user->id)->where('suspended', false)
            ->where('state', UserWordState::NEW->value)->count());

        return ['due' => $due, 'new_available' => $newExisting, 'new_today' => $newToday, 'reviewed_today' => $reviewedToday, 'goal' => $goal];
    }

    /**
     * The VT-2 daily goal rule, the only definition: the day's new-card target is reached, or no new card is left to
     * start and something was reviewed. Used by progress, the XP daily goal bonus and the streak.
     *
     * @param  array{new_today: int, goal: int, new_available: int, reviewed_today: int}  $counts
     */
    public static function goalMet(array $counts): bool
    {
        return $counts['new_today'] >= $counts['goal'] || ($counts['new_available'] === 0 && $counts['reviewed_today'] > 0);
    }

    /**
     * Applies up to N events in order, one transaction per event. A bad event never fails the others.
     *
     * @param  array<int, array<string, mixed>>  $events  validated events
     * @return array<int, array<string, mixed>> one result per event, same order
     */
    public function submit(User $user, array $events): array
    {
        $results = [];
        foreach ($events as $event) {
            $results[] = $this->applyOne($user, $event);
        }
        // Badges depend on totals, so one idempotent check per batch is enough (insert-or-ignore on the primary key).
        if (collect($results)->contains(fn ($r) => ($r['ok'] ?? false) && ! ($r['duplicate'] ?? false))) {
            $this->badges->evaluate($user, 'review');
        }

        return $results;
    }

    /** @param array<string, mixed> $e */
    private function applyOne(User $user, array $e): array
    {
        $eventId = (string) $e['client_event_id'];

        if ($stored = $this->stored($user, $eventId)) {
            return $this->duplicateResult($stored);
        }

        try {
            return DB::transaction(function () use ($user, $e, $eventId) {
                // Soft-deleted rows are excluded by the model scope; foreign and unknown ids look the same.
                $word = UserWord::query()->where('user_id', $user->id)->where('public_id', $e['user_word_id'])->lockForUpdate()->first();
                if (! $word) {
                    return $this->rejected($e, 'unknown_word', 'This word is not in your words.');
                }
                if ($stored = $this->stored($user, $eventId)) {
                    return $this->duplicateResult($stored);
                }

                $received = CarbonImmutable::now();
                $this->plans->assertHasHearts($user, $received);
                $effective = $this->effectiveTime($e['client_reviewed_at'] ?? null, $received, $word->last_reviewed_at);
                $day = $effective->setTimezone(SrsScheduler::timezone())->startOfDay();
                $rating = VocabRating::from($e['rating']);
                if ($rating === VocabRating::AGAIN) {
                    $this->plans->chargeHeart($user, $received);
                }
                $boxBefore = (int) $word->box;

                $next = $this->scheduler->review([
                    'box' => $boxBefore, 'reps' => (int) $word->reps, 'lapses' => (int) $word->lapses,
                    'consecutive_correct' => (int) $word->consecutive_correct,
                    'last_failed_on' => $word->last_failed_on?->toDateString(), 'leech' => (bool) $word->leech,
                ], $rating, $day);

                VocabReview::query()->create([
                    'user_id' => $user->id, 'user_word_id' => $word->id, 'client_event_id' => $eventId,
                    'source' => VocabReviewSource::SRS, 'rating' => $rating, 'box_before' => $boxBefore, 'box_after' => $next['box'],
                    'due_after' => $next['due_on'], 'day_key' => $day->toDateString(), 'reviewed_at' => $effective,
                    'client_reviewed_at' => isset($e['client_reviewed_at']) ? CarbonImmutable::parse($e['client_reviewed_at']) : null,
                    'received_at' => $received, 'latency_ms' => $e['latency_ms'] ?? null, 'applied' => true,
                ]);

                $word->forceFill([
                    'box' => $next['box'], 'state' => $next['state'], 'due_on' => $next['due_on'], 'reps' => $next['reps'],
                    'lapses' => $next['lapses'], 'consecutive_correct' => $next['consecutive_correct'],
                    'last_failed_on' => $next['last_failed_on'], 'leech' => $next['leech'], 'last_reviewed_at' => $effective,
                ])->save();

                // XP and the day's activity commit with the review; the dedupe key makes a replay a no-op (VT-3).
                $this->xp->award($user, XpEventType::REVIEW, $word->public_id, (int) config('vocabulary.xp.review_card', 1), 'review:'.$eventId, $day,
                    ['reviews' => 1], fn () => self::goalMet($this->counts($user, $day)));
                $this->quests->record($user, 'review', 1, $day);

                return [
                    'client_event_id' => $eventId, 'user_word_id' => $word->public_id, 'ok' => true, 'box' => $next['box'],
                    'due_on' => $next['due_on'], 'state' => $next['state'], 'leech' => $next['leech'], 'duplicate' => false,
                ];
            }, 3);
        } catch (QueryException $ex) {
            // A concurrent request stored this event id first (unique user_id + client_event_id): answer with its result.
            if ($stored = $this->stored($user, $eventId)) {
                return $this->duplicateResult($stored);
            }

            return $this->rejected($e, 'event_failed', 'This review could not be saved; please retry.');
        } catch (ApiProblemException $ex) {
            if ($ex->apiReason() !== 'hearts_exhausted') {
                throw $ex;
            }

            return $this->rejected($e, 'hearts_exhausted', $ex->getMessage(), [
                'hearts' => $ex->apiExtra()['hearts'] ?? null,
            ]);
        }
    }

    private function rewardPractice(User $user, string $eventId, string $wordRef, CarbonImmutable $day): void
    {
        $paid = $this->xp->award($user, XpEventType::REVIEW, $wordRef, (int) config('vocabulary.xp.review_card', 1), 'review:'.$eventId, $day, ['reviews' => 1]);
        if ($paid > 0) { // a replayed event pays nothing and counts for no quest
            $this->quests->record($user, 'review', 1, $day);
        }
    }

    /**
     * The end of a practice round (deck-style practice of the learner's own words). A word that needs review and was
     * answered right becomes learned again (GOOD); a missed word goes to review today (AGAIN). A right answer for a
     * word that is not due changes nothing. No heart is charged here: every wrong answer already spent one.
     *
     * Every answered word also earns review XP and quest progress, once per event id. A game passes `$reward` false:
     * it already pays its own XP.
     *
     * @param  array<int, array{client_event_id: string, user_word_id?: string, word_id?: string, correct: bool}>  $results
     * @return int how many words need review afterwards
     */
    public function applyPractice(User $user, array $results, bool $reward = true): int
    {
        $received = CarbonImmutable::now();
        $day = $this->today($received);
        foreach ($results as $r) {
            try {
                DB::transaction(function () use ($user, $r, $received, $day, $reward) {
                    if (! isset($r['user_word_id'])) {
                        if ($reward && VocabWord::query()->where('public_id', $r['word_id'])->where('status', VocabWordStatus::PUBLISHED->value)->exists()) {
                            $this->rewardPractice($user, (string) $r['client_event_id'], $r['word_id'], $day);
                        }

                        return;
                    }
                    $word = UserWord::query()->where('user_id', $user->id)->where('public_id', $r['user_word_id'])->lockForUpdate()->first();
                    if (! $word || $this->stored($user, (string) $r['client_event_id'])) {
                        return;
                    }
                    if ($reward) {
                        $this->rewardPractice($user, (string) $r['client_event_id'], $word->public_id, $day);
                    }
                    $due = ! $word->suspended && $word->due_on !== null && $word->due_on->toDateString() <= $day->toDateString();
                    if ($r['correct'] && ! $due) {
                        return;
                    }
                    $rating = $r['correct'] ? VocabRating::GOOD : VocabRating::AGAIN;
                    $boxBefore = (int) $word->box;
                    $next = $this->scheduler->review([
                        'box' => $boxBefore, 'reps' => (int) $word->reps, 'lapses' => (int) $word->lapses,
                        'consecutive_correct' => (int) $word->consecutive_correct,
                        'last_failed_on' => $word->last_failed_on?->toDateString(), 'leech' => (bool) $word->leech,
                    ], $rating, $day);
                    // A missed word needs review right away, not after the first interval.
                    $dueOn = $r['correct'] ? $next['due_on'] : $day->toDateString();

                    VocabReview::query()->create([
                        'user_id' => $user->id, 'user_word_id' => $word->id, 'client_event_id' => (string) $r['client_event_id'],
                        'source' => VocabReviewSource::PRACTICE, 'rating' => $rating, 'box_before' => $boxBefore, 'box_after' => $next['box'],
                        'due_after' => $dueOn, 'day_key' => $day->toDateString(), 'reviewed_at' => $received,
                        'received_at' => $received, 'applied' => true,
                    ]);
                    $word->forceFill([
                        'box' => $next['box'], 'state' => $next['state'], 'due_on' => $dueOn, 'reps' => $next['reps'],
                        'lapses' => $next['lapses'], 'consecutive_correct' => $next['consecutive_correct'],
                        'last_failed_on' => $next['last_failed_on'], 'leech' => $next['leech'], 'last_reviewed_at' => $received,
                    ])->save();
                }, 3);
            } catch (QueryException $ex) {
                // A concurrent request stored this event id first (unique user_id + client_event_id): nothing more to do.
                if (! $this->stored($user, (string) $r['client_event_id'])) {
                    throw $ex;
                }
            }
        }

        if ($reward) {
            $this->badges->evaluate($user, 'review');
        }

        return $this->words->whereNeedsReview(UserWord::query()->where('user_id', $user->id))->count();
    }

    /** Client time when plausible, else the server time; never before the word's last review (2.5). */
    private function effectiveTime(?string $client, CarbonImmutable $received, ?CarbonInterface $last): CarbonImmutable
    {
        $last = $last ? CarbonImmutable::instance($last) : null;
        if ($client !== null) {
            $at = CarbonImmutable::parse($client);
            $past = (int) config('vocabulary.daily.client_time_max_past_hours', 72);
            $future = (int) config('vocabulary.daily.client_time_max_future_minutes', 2);
            if ($at->gte($received->subHours($past)) && $at->lte($received->addMinutes($future)) && ($last === null || $at->gte($last))) {
                return $at;
            }
        }

        return $last !== null && $last->gt($received) ? $last : $received;
    }

    private function stored(User $user, string $eventId): ?VocabReview
    {
        return VocabReview::query()->where('user_id', $user->id)->where('client_event_id', $eventId)->first();
    }

    private function duplicateResult(VocabReview $review): array
    {
        $word = UserWord::withTrashed()->find($review->user_word_id);

        return [
            'client_event_id' => $review->client_event_id, 'user_word_id' => $word?->public_id, 'ok' => true, 'box' => $review->box_after,
            'due_on' => $review->due_after?->toDateString(), 'state' => $word?->state->value, 'leech' => (bool) $word?->leech, 'duplicate' => true,
        ];
    }

    private function rejected(array $e, string $reason, string $message, array $metadata = []): array
    {
        return [
            'client_event_id' => $e['client_event_id'], 'user_word_id' => $e['user_word_id'], 'ok' => false,
            'error' => ['reason' => $reason, 'message' => $message] + $metadata,
        ];
    }

    /** @return array<int, int> due card ids, oldest due date first, deterministic interleave inside one date */
    private function dueIds(User $user, CarbonImmutable $today): array
    {
        $rows = UserWord::query()->where('user_id', $user->id)->where('suspended', false)->whereNotNull('due_on')
            ->where('due_on', '<=', $today->toDateString())->orderBy('due_on')->orderBy('box')->orderBy('id')
            ->get(['id', 'due_on', 'box']);

        return $rows->groupBy(fn ($r) => $r->due_on->toDateString())
            ->flatMap(fn (Collection $g) => $g->sortBy([fn ($a, $b) => $a->id % self::INTERLEAVE <=> $b->id % self::INTERLEAVE, ['box', 'asc'], ['id', 'asc']]))
            ->pluck('id')->all();
    }

    /** What a flashcard needs: the learner's own fields for custom words, the PUBLISHED bank entry otherwise. */
    private function card(UserWord $u, string $accent): array
    {
        $word = $u->word_id !== null && $u->word?->status === VocabWordStatus::PUBLISHED ? $u->word : null;

        return [
            'user_word_id' => $u->public_id,
            'kind' => $u->word_id === null ? 'custom' : 'bank',
            'term' => $u->term,
            'pos' => $u->pos === '' ? null : $u->pos,
            'is_new' => $u->state === UserWordState::NEW,
            'state' => $u->state->value,
            'box' => $u->box,
            'due_on' => $u->due_on?->toDateString(),
            'leech' => $u->leech,
            'ipa' => $word ? ($accent === 'en-US' ? $word->ipa_us : $word->ipa_uk) : null,
            'meaning' => $u->word_id === null ? $u->meaning : null,
            'example' => $u->word_id === null ? $u->example : null,
            'note' => $u->note,
            'context_sentence' => $u->context_sentence,
            'word_available' => $u->word_id === null || $word !== null,
            'senses' => $word ? $word->senses->map(fn ($s) => [
                'definition_en' => $s->definition_en, 'meaning_vi' => $s->meaning_vi,
                'example_en' => $s->example_en, 'example_vi' => $s->example_vi,
            ])->values()->all() : [],
        ];
    }
}
