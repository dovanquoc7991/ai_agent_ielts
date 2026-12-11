<?php

namespace App\Services\Vocabulary;

use App\Enums\SpellSessionStatus;
use App\Enums\UserWordState;
use App\Enums\VocabReviewSource;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Services\Exams\ProgressService;
use App\Services\Gamification\XpService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** VOC-60 basics and the dashboard vocabulary block. Read-only; days are learner-local (SrsScheduler::timezone). */
class VocabularyProgressService
{
    private const HISTORY_DAYS = 14;

    private const FORECAST_DAYS = 7;

    public function __construct(private readonly ReviewService $reviews, private readonly ProgressService $exams, private readonly XpService $xp) {}

    /** @return array<string, mixed> */
    public function progress(User $user): array
    {
        $tz = SrsScheduler::timezone();
        $today = $this->reviews->today();
        $counts = $this->reviews->counts($user, $today);
        $words = $this->wordCounts($user);

        $from = $today->subDays(self::HISTORY_DAYS - 1);
        $perDay = VocabReview::query()->where('user_id', $user->id)->where('source', VocabReviewSource::SRS->value)
            ->where('day_key', '>=', $from->toDateString())->where('day_key', '<=', $today->toDateString())
            ->selectRaw("day_key, count(*) as n, sum(case when rating in ('GOOD','EASY') then 1 else 0 end) as ok")
            ->groupBy('day_key')->get()->keyBy(fn ($r) => CarbonImmutable::parse($r->day_key)->toDateString());
        $history = [];
        $total = 0;
        $good = 0;
        for ($i = 0; $i < self::HISTORY_DAYS; $i++) {
            $d = $from->addDays($i)->toDateString();
            $n = (int) ($perDay[$d]->n ?? 0);
            $ok = (int) ($perDay[$d]->ok ?? 0);
            $total += $n;
            $good += $ok;
            $history[] = ['date' => $d, 'reviews' => $n, 'accuracy' => $n === 0 ? null : round($ok / $n, 4)];
        }

        $streak = $this->exams->streak($user, $today, $tz);
        $goal = $counts['goal'];

        return [
            'timezone' => $tz,
            'today' => $today->toDateString(),
            'words' => $words,
            'due_today' => $counts['due'],
            'goal' => [
                'daily_new_cards' => $goal,
                'new_today' => $counts['new_today'],
                'reviewed_today' => $counts['reviewed_today'],
                'met_today' => ReviewService::goalMet($counts),
            ],
            'streak' => $streak,
            'xp' => $this->xp->levelInfo($user) + ['today' => $this->todayXp($user, $today)],
            'last_14_days' => $history,
            'accuracy_14d' => $total === 0 ? null : round($good / $total, 4),
            'forecast_7d' => $this->forecast($user, $today),
            'retention' => $this->retention($user, $today),
            'words_learned_7d' => $this->wordsLearned($user, $today),
            'lab_accuracy_30d' => $this->labAccuracy($user, $today),
        ];
    }

    /** Share of SRS reviews rated GOOD/EASY on cards that were in box `min_box` or higher (VOC-60 definition, 8.1). @return array{days: int, min_box: int, reviews: int, rate: ?float} */
    private function retention(User $user, CarbonImmutable $today): array
    {
        $days = (int) config('vocabulary.analytics.retention_days', 30);
        $box = (int) config('vocabulary.analytics.retention_min_box', 3);
        $row = VocabReview::query()->where('user_id', $user->id)->where('source', VocabReviewSource::SRS->value)->where('box_before', '>=', $box)
            ->where('day_key', '>=', $today->subDays($days - 1)->toDateString())->where('day_key', '<=', $today->toDateString())
            ->selectRaw("count(*) as n, coalesce(sum(case when rating in ('GOOD','EASY') then 1 else 0 end), 0) as ok")->first();
        $n = (int) $row->n;

        return ['days' => $days, 'min_box' => $box, 'reviews' => $n, 'rate' => $n === 0 ? null : round((int) $row->ok / $n, 4)];
    }

    /** Saved words whose first SRS review fell in the last `learned_days` local days (today included). */
    private function wordsLearned(User $user, CarbonImmutable $today): int
    {
        $from = $today->subDays((int) config('vocabulary.analytics.learned_days', 7) - 1)->toDateString();
        $first = DB::table('vocab_reviews')->where('user_id', $user->id)->where('source', VocabReviewSource::SRS->value)
            ->groupBy('user_word_id')->havingRaw('min(day_key) >= ?', [$from])->select('user_word_id');

        return DB::query()->fromSub($first, 'f')->count();
    }

    /** Answered lab items of sessions submitted in the last `retention_days` local days, per item category. @return list<array{category: string, answered: int, correct: int, accuracy: ?float}> */
    private function labAccuracy(User $user, CarbonImmutable $today): array
    {
        $from = $today->subDays((int) config('vocabulary.analytics.retention_days', 30) - 1)->utc();

        return DB::table('spell_items')->join('spell_sessions', 'spell_sessions.id', '=', 'spell_items.session_id')
            ->where('spell_sessions.user_id', $user->id)->where('spell_sessions.status', SpellSessionStatus::SUBMITTED->value)
            ->where('spell_sessions.submitted_at', '>=', $from)->whereNotNull('spell_items.is_correct')
            ->groupBy('spell_items.category')->orderBy('spell_items.category')
            ->selectRaw('spell_items.category as category, count(*) as n, sum(spell_items.is_correct) as ok')->get()
            ->map(fn ($r) => ['category' => $r->category, 'answered' => (int) $r->n, 'correct' => (int) $r->ok, 'accuracy' => round((int) $r->ok / (int) $r->n, 4)])->all();
    }

    private function todayXp(User $user, CarbonImmutable $today): int
    {
        return (int) DB::table('daily_activity')->where('user_id', $user->id)->where('day_key', $today->toDateString())->value('xp');
    }

    /** Small block for the dashboard overview. @return array{due_today: int, new: int, learning: int, reviewing: int, mastered: int, total: int} */
    public function dashboard(User $user): array
    {
        $words = $this->wordCounts($user);
        $due = UserWord::query()->where('user_id', $user->id)->where('suspended', false)->whereNotNull('due_on')
            ->where('due_on', '<=', $this->reviews->today()->toDateString())->count();

        return ['due_today' => $due, 'new' => $words['NEW'], 'learning' => $words['LEARNING'], 'reviewing' => $words['REVIEWING'],
            'mastered' => $words['MASTERED'], 'total' => $words['total']];
    }

    /** @return array<string, int> */
    private function wordCounts(User $user): array
    {
        $by = UserWord::query()->where('user_id', $user->id)->select('state', DB::raw('count(*) as n'))->groupBy('state')->pluck('n', 'state');
        $out = [];
        foreach (UserWordState::cases() as $s) {
            $out[$s->value] = (int) ($by[$s->value] ?? 0);
        }
        $flags = UserWord::query()->where('user_id', $user->id)->selectRaw('coalesce(sum(leech), 0) as leech, coalesce(sum(suspended), 0) as suspended')->first();

        return $out + ['total' => array_sum($out), 'leech' => (int) $flags->leech, 'suspended' => (int) $flags->suspended];
    }

    /** Today (overdue included) and the next 6 days. @return array<int, array{date: string, due: int}> */
    private function forecast(User $user, CarbonImmutable $today): array
    {
        $end = $today->addDays(self::FORECAST_DAYS - 1)->toDateString();
        $by = UserWord::query()->where('user_id', $user->id)->where('suspended', false)->whereNotNull('due_on')->where('due_on', '<=', $end)
            ->selectRaw('due_on, count(*) as n')->groupBy('due_on')->get()
            ->groupBy(fn ($r) => max(CarbonImmutable::parse($r->due_on)->toDateString(), $today->toDateString()))
            ->map(fn ($g) => (int) $g->sum('n'));
        $out = [];
        for ($i = 0; $i < self::FORECAST_DAYS; $i++) {
            $d = $today->addDays($i)->toDateString();
            $out[] = ['date' => $d, 'due' => (int) ($by[$d] ?? 0)];
        }

        return $out;
    }
}
