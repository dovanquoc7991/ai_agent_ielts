<?php

namespace App\Services\Gamification;

use App\Enums\UserStatus;
use App\Models\User;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * XP boards (ADR-021). Days and weeks (Monday to Sunday) follow the learning timezone. Only active,
 * non-deleted accounts (admins included) with ranked XP in the period are listed; ties go to whoever reached the total first. An
 * entry never carries a name, email or user id.
 */
class LeaderboardService
{
    private const CATCH_UP_WEEKS = 8;

    private const ORDER = 's.xp DESC, s.at, s.user_id';

    /** Columns an entry is built from. */
    private const PROFILE = ['g.level', 'g.show_aura', 'g.leaderboard_key', 'u.nickname', 'u.avatar_id', 'u.avatar_emoji', 'u.avatar_image_path'];

    /** Local Monday of the current week. */
    public static function currentWeek(): string
    {
        return self::monday(self::today());
    }

    /** GET /leaderboard. @param  'day'|'week'|'all'  $period @return array<string, mixed> */
    public function board(User $user, string $period): array
    {
        $today = self::today();
        $monday = $today->startOfWeek(CarbonInterface::MONDAY);
        [$scores, $previous, $endsAt] = match ($period) {
            'day' => [$this->dayScores($today), $this->dayScores($today->subDay()), $today->addDay()],
            'week' => [$this->weekScores($monday->toDateString()), $this->weekScores($monday->subWeek()->toDateString()), $monday->addWeek()],
            default => [$this->allScores(), $this->allScoresBefore($today), null],
        };

        $top = (int) config('vocabulary.leaderboard.top', 50);
        $rows = DB::query()->fromSub($this->ranked($scores), 'r')
            ->where(fn (Builder $q) => $q->where('pos', '<=', $top)->orWhere('user_id', $user->id))
            ->orderBy('pos')->get();
        $before = $rows->isEmpty() ? collect() : DB::query()->fromSub($this->ranked($previous), 'r')
            ->whereIn('user_id', $rows->pluck('user_id')->all())->pluck('pos', 'user_id');
        $change = fn (object $r): ?int => isset($before[$r->user_id]) ? (int) $before[$r->user_id] - (int) $r->pos : null;

        $mine = $rows->firstWhere('user_id', $user->id);

        return [
            'period' => $period,
            'ends_at' => $endsAt?->toIso8601String(),
            'entries' => $rows->where('pos', '<=', $top)->map(fn (object $r) => $this->entry($r, (int) $r->pos, (int) $r->xp, $user)
                + ['rank_change' => $change($r)])->values()->all(),
            'me' => [
                'rank' => $mine ? (int) $mine->pos : null,
                'xp' => (int) ($mine->xp ?? DB::query()->fromSub($scores, 's')->where('user_id', $user->id)->value('xp')),
                'rank_change' => $mine ? $change($mine) : null,
                // Passing needs strictly more XP: on a tie the earlier one stays ahead.
                'xp_to_next_rank' => $mine && $mine->above_xp !== null ? (int) $mine->above_xp - (int) $mine->xp + 1 : null,
            ],
        ];
    }

    /** Top 3 of the last closed week, as stored; learners who are no longer active are left out. @return array<string, mixed> */
    public function lastWeek(User $user): array
    {
        $week = DB::table('leaderboard_weeks')->max('week_start');
        if ($week === null) {
            return ['week_start' => null, 'week_end' => null, 'entries' => []];
        }
        $rows = $this->learners(DB::table('leaderboard_week_results as s')->where('s.week_start', $week))
            ->orderBy('s.position')
            ->get(['s.user_id', 's.position', 's.xp', ...self::PROFILE]);

        return [
            'week_start' => $week,
            'week_end' => CarbonImmutable::parse($week)->addDays(6)->toDateString(),
            'entries' => $rows->map(fn (object $r) => $this->entry($r, (int) $r->position, (int) $r->xp, $user))->all(),
        ];
    }

    /** The picture path of a learner who is on the leaderboard, or null. */
    public function avatarPath(string $key): ?string
    {
        return $this->learners(DB::table('user_gamification as s')->where('s.leaderboard_key', $key))
            ->where('g.ranked_xp_total', '>', 0)->value('u.avatar_image_path');
    }

    /**
     * Closes every finished week that is still open (at most the last CATCH_UP_WEEKS), oldest first. Safe to run again.
     *
     * @return array{closed: list<string>, champions: list<int>} champions of all weeks in the catch-up window
     */
    public function closeDueWeeks(): array
    {
        $current = CarbonImmutable::parse(self::currentWeek());
        $floor = $current->subWeeks(self::CATCH_UP_WEEKS);
        $last = DB::table('leaderboard_weeks')->max('week_start');
        // Before the first close, only the week that just ended.
        $from = $last !== null ? CarbonImmutable::parse($last)->addWeek() : $current->subWeek();
        $from = $from->min($current->subWeek())->max($floor);

        $closed = [];
        for ($week = $from; $week->lt($current); $week = $week->addWeek()) {
            if ($this->closeWeek($week->toDateString())) {
                $closed[] = $week->toDateString();
            }
        }

        $champions = DB::table('leaderboard_week_results')->where('position', 1)->where('week_start', '>=', $floor->toDateString())
            ->distinct()->pluck('user_id')->map(fn ($id) => (int) $id)->all();

        return ['closed' => $closed, 'champions' => $champions];
    }

    /** Stores the top 3. False when the week was already closed. */
    private function closeWeek(string $week): bool
    {
        return DB::transaction(function () use ($week) {
            if (DB::table('leaderboard_weeks')->insertOrIgnore(['week_start' => $week]) !== 1) {
                return false;
            }
            $podium = DB::query()->fromSub($this->ranked($this->weekScores($week)), 'r')->where('pos', '<=', 3)->get();
            DB::table('leaderboard_week_results')->insert($podium->map(fn (object $r) => [
                'week_start' => $week, 'user_id' => $r->user_id, 'position' => $r->pos, 'xp' => $r->xp,
            ])->all());

            return true;
        }, 3);
    }

    /* Score queries: one row per learner with `user_id`, `xp` and `at` (when the total was reached). */

    private function dayScores(CarbonImmutable $day): Builder
    {
        return DB::table('daily_activity')->where('day_key', $day->toDateString())->where('ranked_xp', '>', 0)
            ->select('user_id', 'ranked_xp as xp', 'ranked_at as at');
    }

    private function weekScores(string $monday): Builder
    {
        return DB::table('daily_activity')
            ->whereBetween('day_key', [$monday, CarbonImmutable::parse($monday)->addDays(6)->toDateString()])
            ->where('ranked_xp', '>', 0)->groupBy('user_id')
            ->select('user_id')->selectRaw('SUM(ranked_xp) as xp, MAX(ranked_at) as at');
    }

    private function allScores(): Builder
    {
        return DB::table('user_gamification')->where('ranked_xp_total', '>', 0)
            ->select('user_id', 'ranked_xp_total as xp', 'ranked_at as at');
    }

    /** All-time totals as they stood at the end of the day before `$today`. */
    private function allScoresBefore(CarbonImmutable $today): Builder
    {
        $since = DB::table('daily_activity')->where('day_key', '>=', $today->toDateString())->where('ranked_xp', '>', 0)
            ->groupBy('user_id')->select('user_id')->selectRaw('SUM(ranked_xp) as xp');

        return DB::table('user_gamification as a')->leftJoinSub($since, 't', 't.user_id', '=', 'a.user_id')
            ->where('a.ranked_xp_total', '>', 0)
            ->select('a.user_id')
            ->selectRaw('CAST(a.ranked_xp_total AS SIGNED) - COALESCE(t.xp, 0) as xp')
            ->selectRaw('CASE WHEN t.user_id IS NULL THEN a.ranked_at ELSE (SELECT MAX(p.ranked_at) FROM daily_activity p'
                .' WHERE p.user_id = a.user_id AND p.day_key < ? AND p.ranked_xp > 0) END as at', [$today->toDateString()]);
    }

    /** Positions (`pos`) among active learners, with the XP of the one above. */
    private function ranked(Builder $scores): Builder
    {
        return $this->learners(DB::query()->fromSub($scores, 's'))->where('s.xp', '>', 0)
            ->select('s.user_id', 's.xp', ...self::PROFILE)
            ->selectRaw('ROW_NUMBER() OVER (ORDER BY '.self::ORDER.') as pos')
            ->selectRaw('LAG(s.xp) OVER (ORDER BY '.self::ORDER.') as above_xp');
    }

    /** Joins `s.user_id` to its summary (`g`) and account (`u`) and keeps only active learners. */
    private function learners(Builder $query): Builder
    {
        return $query->join('user_gamification as g', 'g.user_id', '=', 's.user_id')
            ->join('users as u', 'u.id', '=', 's.user_id')
            ->whereNotNull('g.leaderboard_key')
            ->where('u.status', UserStatus::ACTIVE->value)->whereNull('u.deleted_at');
    }

    /** @return array<string, mixed> */
    private function entry(object $row, int $rank, int $xp, User $user): array
    {
        return [
            'rank' => $rank,
            'key' => $row->leaderboard_key,
            // Only the name the learner asked to be called by; never the full name. Null is shown as an anonymous learner.
            'nickname' => filled($row->nickname) ? $row->nickname : null,
            'code' => substr($row->leaderboard_key, -4),
            'avatar_url' => $row->avatar_image_path ? route('leaderboard.avatar', $row->leaderboard_key) : null,
            'avatar_id' => $row->avatar_id,
            'avatar_emoji' => $row->avatar_emoji,
            'level' => (int) $row->level,
            // 0 when the learner has turned the aura off.
            'aura_tier' => $row->show_aura ? count(array_filter((array) config('vocabulary.aura_levels', []), fn ($l) => $row->level >= $l)) : 0,
            'xp' => $xp,
            'is_me' => (int) $row->user_id === (int) $user->id,
        ];
    }

    private static function today(): CarbonImmutable
    {
        return CarbonImmutable::now(SrsScheduler::timezone())->startOfDay();
    }

    private static function monday(CarbonImmutable $day): string
    {
        return $day->startOfWeek(CarbonInterface::MONDAY)->toDateString();
    }
}
