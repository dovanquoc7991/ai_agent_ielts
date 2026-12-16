<?php

namespace App\Services\Gamification;

use App\Enums\GameSessionPurpose;
use App\Enums\GameSessionStatus;
use App\Enums\XpEventType;
use App\Models\GameSession;
use App\Models\User;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Daily and weekly quests (GAM-24): definitions in `vocabulary.achievements.quests`, progress in `user_quests` (one row per
 * learner, quest and period). A counted quest is called inside the transaction of the event that earns it, so a retried
 * request cannot count twice; a measured quest is recalculated from stored data and is safe to run again. Completion is a
 * guarded UPDATE and the XP bonus has its own ledger dedupe key, so a replay can neither complete a quest twice nor pay
 * twice. Progress only goes up.
 */
class QuestService
{
    public function __construct(private readonly XpService $xp, private readonly ExamRewardRules $exams) {}

    /** Updates the quests an event touches: `$n` finished units, with the result's percentage when it has one. */
    public function record(User $user, string $event, int $n, CarbonImmutable $day, ?int $scorePct = null): void
    {
        foreach ((array) config('vocabulary.achievements.quests', []) as $key => $def) {
            $measure = $def['measure'] ?? null;
            if ($measure !== null) {
                if (in_array($event, $def['on'], true)) {
                    $this->advance($user, $key, $def, $day, 'greatest(progress, least(target, '.$this->measure($user, $measure, $def['period'], $day).'))');
                }

                continue;
            }
            if ($def['event'] !== $event || (isset($def['min_score']) && ($scorePct === null || $scorePct < $def['min_score']))) {
                continue;
            }
            $this->advance($user, $key, $def, $day, 'least(target, progress + '.max(0, $n).')');
        }
    }

    /** Quests of the current day or week, defined ones with zero progress included. @return list<array<string, mixed>> */
    public function current(User $user, string $period, ?CarbonImmutable $now = null): array
    {
        $day = ($now ?? CarbonImmutable::now())->setTimezone(SrsScheduler::timezone())->startOfDay();
        $rows = DB::table('user_quests')->where('user_id', $user->id)->where('period_key', $this->periodKey($period, $day))->get()->keyBy('quest_key');
        $out = [];
        foreach ((array) config('vocabulary.achievements.quests', []) as $key => $def) {
            if ($def['period'] !== $period) {
                continue;
            }
            $r = $rows[$key] ?? null;
            $target = (int) ($r->target ?? $def['target']);
            $out[] = ['key' => $key, 'event' => $def['event'], 'target' => $target, 'progress' => min($target, (int) ($r->progress ?? 0)),
                'completed' => $r?->completed_at !== null, 'completed_at' => $r?->completed_at ? CarbonImmutable::parse($r->completed_at)->toIso8601String() : null,
                'xp' => (int) ($def['xp'] ?? 0)];
        }

        return $out;
    }

    /** @param  array<string, mixed>  $def  @param  string  $progressSql  built from integers only */
    private function advance(User $user, string $key, array $def, CarbonImmutable $day, string $progressSql): void
    {
        $period = $this->periodKey($def['period'], $day);
        $where = ['user_id' => $user->id, 'quest_key' => $key, 'period_key' => $period];
        DB::table('user_quests')->insertOrIgnore($where + ['progress' => 0, 'target' => (int) $def['target']]);
        DB::table('user_quests')->where($where)->whereNull('completed_at')->update(['progress' => DB::raw($progressSql)]);
        $row = DB::table('user_quests')->where($where)->first();
        if ($row->completed_at === null && $row->progress >= $row->target
            && DB::table('user_quests')->where($where)->whereNull('completed_at')->update(['completed_at' => now()]) === 1) {
            $this->xp->award($user, XpEventType::QUEST, $key, (int) ($def['xp'] ?? 0), "quest:{$key}:{$period}", $day);
            if ($def['period'] === 'day') {
                $this->record($user, 'quest', 1, $day); // only weekly measured quests listen to this
            }
        }
    }

    private function periodKey(string $period, CarbonImmutable $day): string
    {
        return ($period === 'week' ? $day->startOfWeek(CarbonInterface::MONDAY) : $day)->toDateString();
    }

    private function measure(User $user, string $name, string $period, CarbonImmutable $day): int
    {
        $from = $period === 'week' ? $day->startOfWeek(CarbonInterface::MONDAY) : $day->startOfDay();
        $to = $period === 'week' ? $from->addDays(7) : $from->addDay();
        $days = fn () => DB::table('daily_activity')->where('user_id', $user->id)
            ->where('day_key', '>=', $from->toDateString())->where('day_key', '<', $to->toDateString());

        return match ($name) {
            'study_minutes' => intdiv((int) $days()->sum('study_seconds'), 60),
            'study_days' => $days()->where(fn ($q) => $q->where('study_seconds', '>=', 60)->orWhere('reviews', '>', 0)
                ->orWhere('game_rounds', '>', 0)->orWhere('lab_sessions', '>', 0))->count(),
            'game_types' => GameSession::query()->where('user_id', $user->id)->where('purpose', GameSessionPurpose::NORMAL->value)->where('status', GameSessionStatus::FINISHED->value)
                ->where('finished_at', '>=', $from->utc())->where('finished_at', '<', $to->utc())->where('correct_count', '>', 0)
                ->distinct()->count('game'),
            'exams' => $this->exams->qualifying($user, $from, $to)->count(),
            'exam_skills' => count($this->exams->skillsPractised($this->exams->qualifying($user, $from, $to))),
            'daily_quests' => DB::table('user_quests')->where('user_id', $user->id)->whereNotNull('completed_at')
                ->where('period_key', '>=', $from->toDateString())->where('period_key', '<', $to->toDateString())
                ->whereIn('quest_key', array_keys(array_filter((array) config('vocabulary.achievements.quests'), fn ($d) => $d['period'] === 'day')))
                ->count(),
            default => 0,
        };
    }
}
