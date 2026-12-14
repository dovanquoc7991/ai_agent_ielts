<?php

namespace App\Services\Gamification;

use App\Enums\XpEventType;
use App\Models\User;
use App\Models\XpLedgerEntry;
use App\Services\Exams\ProgressService;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** What the quests page, the profile and the avatar show about one learner. Besides the aura and title choices, reading the overview awards any badge already reached. */
class GamificationOverview
{
    public function __construct(private readonly XpService $xp, private readonly QuestService $quests,
        private readonly BadgeService $badges, private readonly ProgressService $progress) {}

    /** The avatar's part: cheap enough for every dashboard page. @return array<string, mixed> */
    public function level(User $user): array
    {
        $info = $this->xp->levelInfo($user);
        $levels = (array) config('vocabulary.aura_levels', []);
        $choice = DB::table('user_gamification')->where('user_id', $user->id)->first(['show_aura', 'title_key']);

        return $info + [
            'level_start' => (int) XpService::levelStart($info['level']),
            'aura_levels' => array_values($levels),
            'aura_tier' => count(array_filter($levels, fn ($l) => $info['level'] >= $l)),
            'show_aura' => (bool) ($choice->show_aura ?? true),
            'title_key' => $choice->title_key ?? null,
        ];
    }

    /** @return array<string, mixed> */
    public function show(User $user): array
    {
        // First: it may award badges whose XP belongs in the numbers below.
        $badges = $this->badges->list($user);
        $tz = SrsScheduler::timezone();
        $today = CarbonImmutable::now($tz)->startOfDay();
        $earned = XpLedgerEntry::query()->where('user_id', $user->id)->where('day_key', $today->toDateString())
            ->select('event_type', DB::raw('sum(delta) as total'))->groupBy('event_type')->toBase()->pluck('total', 'event_type');
        $quest = (int) ($earned[XpEventType::QUEST->value] ?? 0);

        return $this->level($user) + [
            'streak' => $this->progress->streak($user, $today, $tz),
            // Activities earn their own XP; quest and medal rewards are not activity XP.
            'today' => ['date' => $today->toDateString(), 'activity_xp' => (int) $earned->sum() - $quest - (int) ($earned[XpEventType::STREAK->value] ?? 0), 'quest_xp' => $quest],
            'quests' => [
                'daily' => $this->quests->current($user, 'day'),
                'weekly' => $this->quests->current($user, 'week'),
                'day_ends_at' => $today->addDay()->toIso8601String(),
                'week_ends_at' => $today->startOfWeek(CarbonInterface::MONDAY)->addWeek()->toIso8601String(),
            ],
            'badges' => $badges,
        ];
    }

    public function setShowAura(User $user, bool $show): void
    {
        $this->save($user, ['show_aura' => $show]);
    }

    /** Wears the title of an earned tier badge, or none. */
    public function setTitle(User $user, ?string $key): void
    {
        if ($key !== null && (config("vocabulary.achievements.badges.$key.family") === null
            || ! DB::table('user_badges')->where('user_id', $user->id)->where('badge_key', $key)->exists())) {
            throw ValidationException::withMessages(['title_key' => 'This title has not been earned yet.']);
        }
        $this->save($user, ['title_key' => $key]);
    }

    /** @param array<string, mixed> $values */
    private function save(User $user, array $values): void
    {
        DB::table('user_gamification')->insertOrIgnore(['user_id' => $user->id, 'xp_total' => 0, 'level' => 1]);
        DB::table('user_gamification')->where('user_id', $user->id)->update($values + ['updated_at' => now()]);
    }
}
