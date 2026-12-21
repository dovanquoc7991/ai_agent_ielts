<?php

namespace App\Services\Vocabulary;

use App\Enums\DeckStepKind;
use App\Enums\IeltsVocabLevel;
use App\Enums\PackStatus;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckStep;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * IELTS vocabulary roadmap (DRAFT). A system deck is a stage: its visible words are learned in short sessions, with a
 * quiz after every few sessions and after the last one. The steps are derived from the word count, only the finished
 * ones are stored. This is the single place that splits a deck into steps and decides what is done or unlocked.
 */
class DeckStepService
{
    public function __construct(private readonly UserDeckService $decks) {}

    /**
     * Steps of a deck with `$words` visible words. `from` and `to` are 1-based places in the deck's word list.
     *
     * @return list<array{kind: DeckStepKind, number: int, from: int, to: int, questions: int}>
     */
    public function plan(int $words): array
    {
        if ($words < 1) {
            return [];
        }
        $size = (int) config('vocabulary.steps.session_words');
        $sessions = intdiv($words, $size);
        if ($sessions === 0 || $words % $size >= (int) config('vocabulary.steps.session_min_words')) {
            $sessions++;
        }

        $steps = [];
        $quizzes = 0;
        $quizFrom = 1;
        for ($n = 1; $n <= $sessions; $n++) {
            $from = ($n - 1) * $size + 1;
            $to = $n === $sessions ? $words : $n * $size;
            $steps[] = ['kind' => DeckStepKind::SESSION, 'number' => $n, 'from' => $from, 'to' => $to, 'questions' => $to - $from + 1];
            if ($n === $sessions || $n % (int) config('vocabulary.steps.sessions_per_quiz') === 0) {
                $steps[] = ['kind' => DeckStepKind::QUIZ, 'number' => ++$quizzes, 'from' => $quizFrom, 'to' => $to,
                    'questions' => min((int) config('vocabulary.steps.quiz_words'), $to - $quizFrom + 1)];
                $quizFrom = $to + 1;
            }
        }

        return $steps;
    }

    /**
     * The learner's view of one deck: its steps in order and the progress made.
     *
     * @return array{steps: list<array<string, mixed>>, progress: array<string, mixed>}
     */
    public function forDeck(User $user, VocabDeck $deck, int $words): array
    {
        $rows = VocabDeckStep::query()->where('user_id', $user->id)->where('deck_id', $deck->id)->get();
        $steps = $this->merge($this->plan($words), $rows);

        return ['steps' => $steps, 'progress' => $this->progress($steps)];
    }

    /**
     * The three levels with their stages (published system decks that hold words). A deck without a level counts as
     * FUNDAMENTAL. `current_level` is the level practised last, else the first one that has stages.
     */
    public function roadmap(User $user): array
    {
        $decks = $this->decks->publishedSystem()->filter(fn (VocabDeck $d) => $d->getAttribute('word_count') > 0)->values();
        $rows = VocabDeckStep::query()->where('user_id', $user->id)->whereIn('deck_id', $decks->pluck('id'))->get();
        $byDeck = $rows->groupBy('deck_id');

        $stages = $decks->map(fn (VocabDeck $d) => [
            'deck' => $d,
            'level' => $d->ielts_level ?? IeltsVocabLevel::FUNDAMENTAL,
            'progress' => $this->progress($this->merge($this->plan((int) $d->getAttribute('word_count')), $byDeck->get($d->id, collect()))),
        ]);
        $last = $rows->sortByDesc(fn (VocabDeckStep $r) => [$r->updated_at, $r->id])->first();
        $current = $last ? $stages->first(fn ($s) => $s['deck']->id === $last->deck_id)['level'] : null;

        $levels = collect(IeltsVocabLevel::cases())->map(function (IeltsVocabLevel $level) use ($stages) {
            $own = $stages->filter(fn ($s) => $s['level'] === $level)->values();

            return ['level' => $level, 'stages' => $own] + $this->sum($own);
        });
        $current ??= $levels->first(fn ($l) => $l['stages']->isNotEmpty())['level'] ?? IeltsVocabLevel::BASIC;

        return ['current_level' => $current, 'levels' => $levels] + $this->sum($stages);
    }

    /**
     * Hub tiles: every visible type with its published packs rolled up. Type progress = sum over its packs' stations.
     * COMING_SOON (`coming_soon`) is derived: no published pack with a visible station.
     */
    public function groups(User $user): array
    {
        $groups = VocabGroup::query()->where('visible', true)->orderBy('position')->orderBy('id')->get();
        $loaded = $this->loadPacks($user, VocabPack::query()->whereIn('group_id', $groups->pluck('id')));

        return $groups->map(function (VocabGroup $g) use ($loaded) {
            $packs = $loaded['packs']->filter(fn ($p) => $p['pack']->group_id === $g->id)->values();

            return ['group' => $g, 'packs_count' => $packs->count(), // A topic has a station in each pack (an IELTS topic in each level), so it is counted once.
                'topics_count' => $packs->flatMap(fn ($p) => $p['stations'])->pluck('deck.topic_id')->unique()->count(), 'coming_soon' => $packs->isEmpty()]
                + $this->sum($packs->flatMap(fn ($p) => $p['stations']));
        })->all();
    }

    /**
     * Pack picker of a type, by difficulty then position. 404 for an unknown or hidden type.
     *
     * @return array{group: VocabGroup, current_pack: ?string, packs: Collection}
     */
    public function packs(User $user, string $type): array
    {
        $group = VocabGroup::query()->where('visible', true)->where('slug', $type)->firstOrFail();
        $loaded = $this->loadPacks($user, VocabPack::query()->where('group_id', $group->id));

        return ['group' => $group, 'current_pack' => $loaded['current']?->slug, 'packs' => $loaded['packs']];
    }

    /**
     * The map of one pack: its stations with progress. 404 for an unknown, hidden, unpublished or empty pack.
     * `current_station` is the station practised last, else the first one not completed.
     *
     * @return array<string, mixed>
     */
    public function journey(User $user, string $type, string $pack): array
    {
        $group = VocabGroup::query()->where('visible', true)->where('slug', $type)->firstOrFail();
        $siblings = $this->packs($user, $type)['packs'];
        $entry = $siblings->first(fn ($p) => $p['pack']->slug === $pack);
        abort_if($entry === null, 404);

        $stations = $entry['stations'];
        $current = $stations->filter(fn ($s) => $s['last_at'] !== null)->sortByDesc('last_at')->first()
            ?? $stations->first(fn ($s) => $s['progress']['status'] !== 'COMPLETED')
            ?? $stations->first();

        return ['group' => $group, 'siblings' => $siblings, 'current_station' => $current['deck']->public_id] + $entry;
    }

    /**
     * Published packs of the query with their visible stations (published system decks holding words), progress per
     * station, learners started and the pack practised last. Packs without a visible station are left out.
     *
     * @return array{packs: Collection, current: ?VocabPack}
     */
    private function loadPacks(User $user, $query): array
    {
        $packs = $query->where('status', PackStatus::PUBLISHED->value)->orderBy('difficulty')->orderBy('position')->orderBy('id')->get();
        $decks = $this->decks->publishedStations($packs->pluck('id'))->filter(fn (VocabDeck $d) => $d->getAttribute('word_count') > 0)->values();
        $ids = $decks->pluck('id');
        $rows = VocabDeckStep::query()->where('user_id', $user->id)->whereIn('deck_id', $ids)->get()->groupBy('deck_id');
        $learners = VocabDeckStep::query()->join('vocab_decks', 'vocab_decks.id', '=', 'vocab_deck_steps.deck_id')
            ->whereIn('vocab_deck_steps.deck_id', $ids)->groupBy('vocab_decks.pack_id')
            ->selectRaw('vocab_decks.pack_id, count(distinct vocab_deck_steps.user_id) as n')->pluck('n', 'pack_id');

        $out = $packs->map(function (VocabPack $p) use ($decks, $rows, $learners) {
            $stations = $decks->where('pack_id', $p->id)->values()->map(function (VocabDeck $d) use ($rows) {
                $own = $rows->get($d->id, collect());

                return ['deck' => $d, 'progress' => $this->progress($this->merge($this->plan((int) $d->getAttribute('word_count')), $own)),
                    'last_at' => $own->max('updated_at')];
            });

            return ['pack' => $p, 'stations' => $stations, 'words_count' => (int) $stations->sum(fn ($s) => $s['deck']->getAttribute('word_count')),
                'learners_started' => (int) ($learners[$p->id] ?? 0),
                // No published_at column: "new" is measured from the pack's created_at.
                'is_new' => $p->created_at !== null && $p->created_at->gte(now()->subDays(14)),
                'last_at' => $stations->max('last_at')] + $this->sum($stations);
        })->filter(fn ($p) => $p['stations']->isNotEmpty())->values();

        return ['packs' => $out, 'current' => $out->filter(fn ($p) => $p['last_at'] !== null)->sortByDesc('last_at')->first()['pack'] ?? null];
    }

    /**
     * Marks a step as finished. Safe to repeat: the first completion time and the best score are kept.
     *
     * @throws ReasonedValidationException 422 step_unknown, step_locked or step_total
     */
    public function complete(User $user, VocabDeck $deck, int $words, DeckStepKind $kind, int $number, int $correct, int $total): array
    {
        $step = collect($this->forDeck($user, $deck, $words)['steps'])->first(fn ($s) => $s['kind'] === $kind->value && $s['number'] === $number);
        if (! $step) {
            throw ReasonedValidationException::reason('step_unknown', ['number' => 'This deck has no such step.']);
        }
        if (! $step['unlocked']) {
            throw ReasonedValidationException::reason('step_locked', ['number' => 'Finish the previous step first.']);
        }
        if ($total > $step['questions']) {
            throw ReasonedValidationException::reason('step_total', ['total' => 'The total is higher than the words of this step.']);
        }

        DB::transaction(function () use ($user, $deck, $kind, $number, $correct, $total) {
            $key = ['user_id' => $user->id, 'deck_id' => $deck->id, 'kind' => $kind->value, 'number' => $number];
            $now = now();
            VocabDeckStep::query()->insertOrIgnore($key + ['best_correct' => $correct, 'total' => $total, 'completed_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
            $row = VocabDeckStep::query()->where($key)->lockForUpdate()->firstOrFail();
            if ($correct * $row->total > $row->best_correct * $total) {
                $row->fill(['best_correct' => $correct, 'total' => $total]);
            }
            $row->updated_at = $now;
            $row->save();
        });

        return $this->forDeck($user, $deck, $words);
    }

    /** A step opens when the one before it is finished; a finished step stays open. */
    private function merge(array $plan, Collection $rows): array
    {
        $done = $rows->keyBy(fn (VocabDeckStep $r) => $r->kind->value.$r->number);
        $open = true;

        return array_map(function (array $s) use ($done, &$open) {
            $row = $done->get($s['kind']->value.$s['number']);
            $unlocked = $open || $row !== null;
            $open = $row !== null;

            return ['kind' => $s['kind']->value] + $s + [
                'completed' => $row !== null,
                'unlocked' => $unlocked,
                'best_correct' => $row?->best_correct,
                'best_total' => $row?->total,
            ];
        }, $plan);
    }

    private function progress(array $steps): array
    {
        $total = count($steps);
        $done = count(array_filter($steps, fn ($s) => $s['completed']));

        return [
            'steps_done' => $done,
            'steps_total' => $total,
            'percent' => $this->percent($done, $total),
            'status' => $done === 0 ? 'NOT_STARTED' : ($done < $total ? 'IN_PROGRESS' : 'COMPLETED'),
        ];
    }

    /** Sums station-level items (`progress`) or already summed items (pack entries carry `steps_done` themselves). */
    private function sum(Collection $stages): array
    {
        $done = (int) $stages->sum('progress.steps_done');
        $total = (int) $stages->sum('progress.steps_total');

        return ['steps_done' => $done, 'steps_total' => $total, 'percent' => $this->percent($done, $total)];
    }

    /** Rounded down, so 100 always means everything is finished. */
    private function percent(int $done, int $total): int
    {
        return $total === 0 ? 0 : intdiv($done * 100, $total);
    }
}
