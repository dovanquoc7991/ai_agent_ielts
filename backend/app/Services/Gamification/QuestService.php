<?php

namespace App\Services\Gamification;

use App\Enums\XpEventType;
use App\Models\User;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Daily quests (GAM-24): definitions in `vocabulary.achievements.quests`, progress in `user_quests` (one row per learner, quest
 * and local day). Called inside the transaction of the event that earns it, so a retried request, which never reaches the hook
 * a second time, cannot count twice; completion is a guarded UPDATE and the XP bonus has its own ledger dedupe key, so a replay
 * can neither complete a quest twice nor pay twice. Progress only goes up.
 */
class QuestService
{
    public function __construct(private readonly XpService $xp) {}

    /** Adds `$n` finished units of `$event` (review, game, spelling) to today's quests for that event. */
    public function record(User $user, string $event, int $n, CarbonImmutable $day): void
    {
        $period = $day->toDateString();
        foreach ((array) config('vocabulary.achievements.quests', []) as $key => $def) {
            if ($def['event'] !== $event) {
                continue;
            }
            $where = ['user_id' => $user->id, 'quest_key' => $key, 'period_key' => $period];
            DB::table('user_quests')->insertOrIgnore($where + ['progress' => 0, 'target' => (int) $def['target']]);
            DB::table('user_quests')->where($where)->whereNull('completed_at')->update(['progress' => DB::raw('least(target, progress + '.max(0, $n).')')]);
            $row = DB::table('user_quests')->where($where)->first();
            if ($row->completed_at === null && $row->progress >= $row->target
                && DB::table('user_quests')->where($where)->whereNull('completed_at')->update(['completed_at' => now()]) === 1) {
                $this->xp->award($user, XpEventType::QUEST, $key, (int) ($def['xp'] ?? 0), "quest:{$key}:{$period}", $day);
            }
        }
    }

    /** Today's quests, defined ones with zero progress included. @return list<array<string, mixed>> */
    public function today(User $user, ?CarbonImmutable $now = null): array
    {
        $period = ($now ?? CarbonImmutable::now())->setTimezone(SrsScheduler::timezone())->toDateString();
        $rows = DB::table('user_quests')->where('user_id', $user->id)->where('period_key', $period)->get()->keyBy('quest_key');
        $out = [];
        foreach ((array) config('vocabulary.achievements.quests', []) as $key => $def) {
            $r = $rows[$key] ?? null;
            $target = (int) ($r->target ?? $def['target']);
            $out[] = ['key' => $key, 'event' => $def['event'], 'target' => $target, 'progress' => min($target, (int) ($r->progress ?? 0)),
                'completed' => $r?->completed_at !== null, 'completed_at' => $r?->completed_at ? CarbonImmutable::parse($r->completed_at)->toIso8601String() : null,
                'xp' => (int) ($def['xp'] ?? 0)];
        }

        return $out;
    }
}
