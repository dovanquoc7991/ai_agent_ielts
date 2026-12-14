<?php

namespace App\Services\Gamification;

use App\Enums\XpEventType;
use App\Models\User;
use App\Models\UserGamification;
use App\Models\XpLedgerEntry;
use App\Services\Exams\ProgressService;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * XP ledger (VOCABULARY_ARCHITECTURE 8.1). Append-only `xp_ledger` with unique (user_id, dedupe_key): a repeated award is
 * a no-op. Summary rows (`user_gamification`, `daily_activity`) change in the same transaction as the ledger insert, and
 * the learner's `user_gamification` row is locked first so concurrent awards of one learner are serialised. The
 * application never writes a negative delta and level / XP never go down. Learner content is never logged.
 *
 * Ranked XP (ADR-021) is kept beside the totals: all XP of a day in the current week.
 * XP backdated to an earlier week is not ranked.
 */
class XpService
{
    public function __construct(private readonly ProgressService $exams) {}

    /**
     * Awards XP once per dedupe key and records the day's activity counters.
     *
     * @param  array{reviews?: int, game_rounds?: int, lab_sessions?: int}  $counters  added to daily_activity (only when the key is new)
     * @param  Closure|null  $goalCheck  evaluated only while the day's goal is not yet met; true marks it met and pays the
     *                                   once-per-day goal bonus (the rule itself lives in ReviewService::goalMet)
     * @return int XP actually granted (0 for a duplicate key); there is no daily limit
     */
    public function award(User $user, XpEventType $type, string $sourceRef, int $points, string $dedupeKey, CarbonImmutable $day, array $counters = [], ?Closure $goalCheck = null): int
    {
        return DB::transaction(function () use ($user, $type, $sourceRef, $points, $dedupeKey, $day, $counters, $goalCheck) {
            $this->lockSummary($user);
            if (XpLedgerEntry::query()->where('user_id', $user->id)->where('dedupe_key', $dedupeKey)->lockForUpdate()->exists()) {
                return 0;
            }

            $granted = max(0, $points);
            $ranked = $this->rankedGain($day, $granted);
            if ($granted > 0) {
                XpLedgerEntry::query()->create([
                    'user_id' => $user->id, 'event_type' => $type, 'source_ref' => $sourceRef, 'delta' => $granted,
                    'dedupe_key' => $dedupeKey, 'day_key' => $day->toDateString(),
                ]);
            }
            $this->bumpActivity($user, $day, $counters, $granted, $ranked);
            $bonus = 0;
            if ($goalCheck !== null && ! $this->goalMet($user, $day) && $goalCheck()) {
                DB::table('daily_activity')->where('user_id', $user->id)->where('day_key', $day->toDateString())->update(['goal_met' => true]);
                $bonus = $this->award($user, XpEventType::DAILY_GOAL, $day->toDateString(), (int) config('vocabulary.xp.daily_goal_bonus', 10), 'goal:'.$day->toDateString(), $day); // updates the summary itself
            }

            if ($granted > 0) {
                $xp = (int) DB::table('user_gamification')->where('user_id', $user->id)->lockForUpdate()->value('xp_total') + $granted;
                DB::table('user_gamification')->where('user_id', $user->id)->update(['xp_total' => $xp, 'level' => self::levelFor($xp), 'updated_at' => now()]
                    + ($ranked > 0 ? ['ranked_xp_total' => DB::raw('ranked_xp_total + '.$ranked), 'ranked_at' => now()] : []));
            }

            return $granted + $bonus;
        });
    }

    /** Level of a total: level L starts at level_step * (L - 1) * L / 2 XP, capped at max_level. */
    public static function levelFor(int $xp): int
    {
        $max = max(1, (int) config('vocabulary.xp.max_level', 50));
        $level = 1;
        while ($level < $max && $xp >= self::levelStart($level + 1)) {
            $level++;
        }

        return $level;
    }

    public static function levelStart(int $level): int
    {
        return (int) config('vocabulary.xp.level_step', 100) * ($level - 1) * $level / 2;
    }

    /** XP (total, level, xp_to_next) of a learner; nulls `xp_to_next` at the top level. @return array{xp_total: int, level: int, xp_to_next: ?int} */
    public function levelInfo(User $user): array
    {
        $total = (int) DB::table('user_gamification')->where('user_id', $user->id)->value('xp_total');
        $level = self::levelFor($total);
        $max = (int) config('vocabulary.xp.max_level', 50);

        return ['xp_total' => $total, 'level' => $level, 'xp_to_next' => $level >= $max ? null : self::levelStart($level + 1) - $total];
    }

    /** GET /vocabulary/gamification (xp part and streak; the games quota is added by the controller). @return array<string, mixed> */
    public function summary(User $user): array
    {
        $tz = SrsScheduler::timezone();
        $today = CarbonImmutable::now($tz)->startOfDay();
        $row = DB::table('daily_activity')->where('user_id', $user->id)->where('day_key', $today->toDateString())->first();

        return $this->levelInfo($user) + [
            'today' => [
                'date' => $today->toDateString(),
                'xp' => (int) ($row->xp ?? 0),
                'reviews' => (int) ($row->reviews ?? 0),
                'game_rounds' => (int) ($row->game_rounds ?? 0),
                'lab_sessions' => (int) ($row->lab_sessions ?? 0),
                'goal_met' => (bool) ($row->goal_met ?? false),
            ],
            'streak' => $this->exams->streak($user, $today, $tz),
        ];
    }

    private function lockSummary(User $user): void
    {
        UserGamification::ensureFor((int) $user->id);
        DB::table('user_gamification')->where('user_id', $user->id)->lockForUpdate()->first();
    }

    /** How much of an award counts for ranking. */
    private function rankedGain(CarbonImmutable $day, int $granted): int
    {
        // A finished week is never added to (offline reviews can be backdated into it).
        return $day->startOfWeek(CarbonInterface::MONDAY)->toDateString() === LeaderboardService::currentWeek() ? $granted : 0;
    }

    /** @param array{reviews?: int, game_rounds?: int, lab_sessions?: int} $counters */
    private function bumpActivity(User $user, CarbonImmutable $day, array $counters, int $xp, int $ranked): void
    {
        $key = ['user_id' => $user->id, 'day_key' => $day->toDateString()];
        DB::table('daily_activity')->insertOrIgnore($key);
        DB::table('daily_activity')->where($key)->update([
            'reviews' => DB::raw('reviews + '.(int) ($counters['reviews'] ?? 0)),
            'game_rounds' => DB::raw('game_rounds + '.(int) ($counters['game_rounds'] ?? 0)),
            'lab_sessions' => DB::raw('lab_sessions + '.(int) ($counters['lab_sessions'] ?? 0)),
            'xp' => DB::raw('xp + '.$xp),
        ] + ($ranked > 0 ? ['ranked_xp' => DB::raw('ranked_xp + '.$ranked), 'ranked_at' => now()] : []));
    }

    private function goalMet(User $user, CarbonImmutable $day): bool
    {
        return (bool) DB::table('daily_activity')->where('user_id', $user->id)->where('day_key', $day->toDateString())->value('goal_met');
    }
}
