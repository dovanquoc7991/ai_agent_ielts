<?php

namespace App\Services\Gamification;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Rewards worth reading again later, for the notification feed (ADR-019): medals and achievements, completed quests and
 * new levels. Derived from what is already stored, nothing new per user. XP gains on their own are left out: they come
 * with every answer and would bury the rest.
 */
class RewardNotices
{
    /** @return list<array{key: string, kind: string, title: string, at: Carbon}> in no particular order */
    public function between(User $user, Carbon $since, Carbon $now): array
    {
        $out = [];

        $badges = DB::table('user_badges')->where('user_id', $user->id)->whereBetween('awarded_at', [$since, $now])
            ->get(['badge_key', 'awarded_at']);
        foreach ($badges as $b) {
            $out[] = ['key' => 'badge:'.$b->badge_key, 'kind' => 'badge', 'title' => $b->badge_key, 'at' => Carbon::parse($b->awarded_at)];
        }

        $quests = DB::table('user_quests')->where('user_id', $user->id)->whereBetween('completed_at', [$since, $now])
            ->get(['quest_key', 'period_key', 'completed_at']);
        foreach ($quests as $q) {
            $out[] = ['key' => "quest:{$q->quest_key}:{$q->period_key}", 'kind' => 'quest', 'title' => $q->quest_key, 'at' => Carbon::parse($q->completed_at)];
        }

        return array_merge($out, $this->levels($user, $since, $now));
    }

    /**
     * The levels reached in the window: replayed from the total before it, one gain at a time.
     *
     * @return list<array{key: string, kind: string, title: string, at: Carbon}>
     */
    private function levels(User $user, Carbon $since, Carbon $now): array
    {
        $gains = DB::table('xp_ledger')->where('user_id', $user->id)->where('created_at', '>=', $since)
            ->orderBy('created_at')->orderBy('id')->get(['delta', 'created_at']);
        if ($gains->isEmpty()) {
            return [];
        }
        $total = max(0, (int) DB::table('user_gamification')->where('user_id', $user->id)->value('xp_total') - (int) $gains->sum('delta'));
        $level = XpService::levelFor($total);
        $out = [];
        foreach ($gains as $gain) {
            $total += (int) $gain->delta;
            $reached = XpService::levelFor($total);
            $at = Carbon::parse($gain->created_at);
            if ($reached > $level && $at->lte($now)) {
                $out[] = ['key' => 'level:'.$reached, 'kind' => 'level', 'title' => (string) $reached, 'at' => $at];
            }
            $level = $reached;
        }

        return $out;
    }
}
