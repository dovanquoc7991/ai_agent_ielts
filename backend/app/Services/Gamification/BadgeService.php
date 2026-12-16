<?php

namespace App\Services\Gamification;

use App\Enums\AttemptStatus;
use App\Enums\GameSessionPurpose;
use App\Enums\GameSessionStatus;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Enums\SpellSessionStatus;
use App\Enums\XpEventType;
use App\Models\GameSession;
use App\Models\SpellSession;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Services\Exams\ProgressService;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Badges (GAM-24): definitions in `vocabulary.achievements.badges`. `evaluate` re-checks the badges of one kind of event and
 * inserts the ones reached with insert-or-ignore on the primary key (user_id, badge_key), so it is idempotent and safe to
 * call again after a retry. A badge is never removed. `list` checks every badge first, so a target reached before the badge
 * existed, or whose reward failed, is not left showing as full but locked.
 */
class BadgeService
{
    public function __construct(private readonly XpService $xp, private readonly ProgressService $progress,
        private readonly ExamRewardRules $exams) {}

    /**
     * @param  ?string  $event  the kind of activity that just happened; null checks every badge
     * @return list<string> keys awarded by this call
     */
    public function evaluate(User $user, ?string $event = null): array
    {
        $defs = (array) config('vocabulary.achievements.badges', []);
        $earned = DB::table('user_badges')->where('user_id', $user->id)->pluck('badge_key')->all();
        $awarded = [];
        $values = []; // several tiers share a metric: each is counted once per call
        foreach ($defs as $key => $def) {
            if (in_array($key, $earned, true) || ($event !== null && ! in_array($event, $def['on'], true))) {
                continue;
            }
            if (($values[$def['metric']] ??= $this->metric($user, $def['metric'])) < $def['target']) {
                continue;
            }
            // The badge and its XP are saved together, so a failed payment is retried at the next event.
            $new = DB::transaction(function () use ($user, $key, $def) {
                if (DB::table('user_badges')->insertOrIgnore(['user_id' => $user->id, 'badge_key' => $key, 'awarded_at' => now()]) !== 1) {
                    return false;
                }
                if (($def['xp'] ?? 0) > 0) {
                    $this->xp->award($user, XpEventType::STREAK, $key, (int) $def['xp'], 'badge:'.$key,
                        CarbonImmutable::now(SrsScheduler::timezone())->startOfDay());
                }

                return true;
            }, 3);
            if ($new) {
                $awarded[] = $key;
                unset($values['level']); // the XP just paid may have raised the level
            }
        }

        return $awarded;
    }

    /** Badges with progress for GET /vocabulary/achievements. @return list<array<string, mixed>> */
    public function list(User $user): array
    {
        $this->evaluate($user);
        $earned = DB::table('user_badges')->where('user_id', $user->id)->pluck('awarded_at', 'badge_key');
        $out = [];
        $values = [];
        foreach ((array) config('vocabulary.achievements.badges', []) as $key => $def) {
            $at = $earned[$key] ?? null;
            $progress = $at !== null ? (int) $def['target'] : min((int) $def['target'], $values[$def['metric']] ??= $this->metric($user, $def['metric']));
            $out[] = ['key' => $key, 'family' => $def['family'] ?? null, 'tier' => $def['tier'] ?? null, 'target' => (int) $def['target'], 'progress' => $progress, 'earned' => $at !== null,
                'awarded_at' => $at ? CarbonImmutable::parse($at)->toIso8601String() : null];
        }

        return $out;
    }

    private function metric(User $user, string $name): int
    {
        return match ($name) {
            'reviews' => VocabReview::query()->where('user_id', $user->id)->count(),
            'learned_words' => UserWord::query()->where('user_id', $user->id)->where('reps', '>', 0)->count(),
            'games' => GameSession::query()->where('user_id', $user->id)->where('purpose', GameSessionPurpose::NORMAL->value)->where('status', GameSessionStatus::FINISHED->value)->count(),
            'lab_sessions' => SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)->count(),
            'lab_correct' => (int) SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)->sum('correct_count'),
            'goal_days' => DB::table('daily_activity')->where('user_id', $user->id)->where('goal_met', true)->count(),
            'perfect_labs' => SpellSession::query()->where('user_id', $user->id)->where('status', SpellSessionStatus::SUBMITTED->value)
                ->where('score_pct', 100)->where('item_count', '>=', (int) config('vocabulary.lab.item_count_min', 5))->count(),
            'exams' => $this->exams->qualifyingCount($user),
            'listening_band' => $this->bestBand($user, Skill::LISTENING),
            'reading_band' => $this->bestBand($user, Skill::READING),
            'streak' => (int) $this->progress->streak($user, CarbonImmutable::now(SrsScheduler::timezone())->startOfDay(), SrsScheduler::timezone())['longest'],
            'level' => $this->xp->levelInfo($user)['level'],
            'weekly_wins' => DB::table('leaderboard_week_results')->where('user_id', $user->id)->where('position', 1)->count(),
            default => 0,
        };
    }

    /** Best verified band of the learner's submitted attempts for one skill, times ten (6.5 -> 65). */
    private function bestBand(User $user, Skill $skill): int
    {
        $band = DB::table('scoring_records')->join('exam_attempts', 'exam_attempts.id', '=', 'scoring_records.exam_attempt_id')
            ->where('exam_attempts.user_id', $user->id)->where('exam_attempts.status', AttemptStatus::SUBMITTED->value)
            ->where('scoring_records.status', ScoringStatus::VERIFIED->value)->where('scoring_records.skill', $skill->value)
            ->max('scoring_records.band');

        return (int) round((float) $band * 10);
    }
}
