<?php

namespace App\Services\Gamification;

use App\Enums\XpEventType;
use App\Models\ExamAttempt;
use App\Models\User;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Rewards of activities whose own write must never fail because of them (exam submit, saving a word, study time). Each
 * runs after that write in its own transaction; a failure is reported and the reward is skipped.
 */
class ActivityRewards
{
    public function __construct(private readonly XpService $xp, private readonly QuestService $quests,
        private readonly BadgeService $badges, private readonly ExamRewardRules $exams) {}

    public function examSubmitted(ExamAttempt $attempt): void
    {
        $this->run(function () use ($attempt) {
            if (! $this->exams->qualifies($attempt)) {
                return;
            }
            $user = User::query()->findOrFail($attempt->user_id);
            $day = $this->today();
            $this->xp->award($user, XpEventType::EXAM, $attempt->public_id,
                (int) config('vocabulary.exam_xp.points.'.$attempt->mode->value, 0), 'exam:'.$attempt->public_id, $day);
            $this->quests->record($user, 'exam', 1, $day);
            $this->badges->evaluate($user, 'exam');
        });
    }

    public function wordSaved(User $user): void
    {
        $this->run(function () use ($user) {
            $this->quests->record($user, 'word', 1, $this->today());
            $this->badges->evaluate($user, 'word');
        });
    }

    public function studyTimeRecorded(User $user): void
    {
        $this->run(function () use ($user) {
            $this->quests->record($user, 'study', 1, $this->today());
            $this->badges->evaluate($user, 'study');
        });
    }

    private function today(): CarbonImmutable
    {
        return CarbonImmutable::now(SrsScheduler::timezone())->startOfDay();
    }

    private function run(Closure $work): void
    {
        try {
            DB::transaction($work, 3);
        } catch (Throwable $e) {
            report($e);
        }
    }
}
