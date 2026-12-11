<?php

namespace App\Services\Gamification;

use App\Enums\GameSessionStatus;
use App\Enums\SpellSessionStatus;
use App\Models\GameSession;
use App\Models\SpellSession;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Badges (GAM-24): definitions in `vocabulary.achievements.badges`. `evaluate` re-checks the badges of one kind of event and
 * inserts the ones reached with insert-or-ignore on the primary key (user_id, badge_key), so it is idempotent and safe to
 * call again after a retry. A badge is never removed.
 */
class BadgeService
{
    /** @return list<string> keys awarded by this call */
    public function evaluate(User $user, string $event): array
    {
        $defs = (array) config('vocabulary.achievements.badges', []);
        $earned = DB::table('user_badges')->where('user_id', $user->id)->pluck('badge_key')->all();
        $awarded = [];
        foreach ($defs as $key => $def) {
            if (in_array($key, $earned, true) || ! in_array($event, $def['on'], true)) {
                continue;
            }
            if ($this->metric($user, $def['metric']) >= $def['target']
                && DB::table('user_badges')->insertOrIgnore(['user_id' => $user->id, 'badge_key' => $key, 'awarded_at' => now()]) === 1) {
                $awarded[] = $key;
            }
        }

        return $awarded;
    }

    /** Badges with progress for GET /vocabulary/achievements. @return list<array<string, mixed>> */
    public function list(User $user): array
    {
        $earned = DB::table('user_badges')->where('user_id', $user->id)->pluck('awarded_at', 'badge_key');
        $out = [];
        foreach ((array) config('vocabulary.achievements.badges', []) as $key => $def) {
            $at = $earned[$key] ?? null;
            $progress = $at !== null ? (int) $def['target'] : min((int) $def['target'], $this->metric($user, $def['metric']));
            $out[] = ['key' => $key, 'target' => (int) $def['target'], 'progress' => $progress, 'earned' => $at !== null,
                'awarded_at' => $at ? CarbonImmutable::parse($at)->toIso8601String() : null];
        }

        return $out;
    }

    private function metric(User $user, string $name): int
    {
        return match ($name) {
            'reviews' => VocabReview::query()->where('user_id', $user->id)->count(),
            'learned_words' => UserWord::query()->where('user_id', $user->id)->where('reps', '>', 0)->count(),
            'games' => GameSession::query()->where('user_id', $user->id)->where('status', GameSessionStatus::FINISHED->value)->count(),
            'lab_sessions' => SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)->count(),
            'lab_correct' => (int) SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)->sum('correct_count'),
            'goal_days' => DB::table('daily_activity')->where('user_id', $user->id)->where('goal_met', true)->count(),
            default => 0,
        };
    }
}
