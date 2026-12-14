<?php

namespace App\Services\Gamification;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\Skill;
use App\Models\ExamAttempt;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** Which exam attempts earn rewards: SUBMITTED ones with at least `vocabulary.exam_xp.min_answered_pct` answered. */
class ExamRewardRules
{
    public function qualifies(ExamAttempt $attempt): bool
    {
        if ($attempt->status !== AttemptStatus::SUBMITTED) {
            return false;
        }
        $total = $attempt->questionTotal();

        return $total > 0 && $attempt->answeredCount() * 100 >= (int) config('vocabulary.exam_xp.min_answered_pct', 50) * $total;
    }

    /** Same rule as `qualifies`, counted in one query however long the learner's history is. */
    public function qualifyingCount(User $user): int
    {
        $answered = '(select count(*) from attempt_answers where attempt_answers.exam_attempt_id = exam_attempts.id and attempt_answers.answer is not null)';
        $total = '(select coalesce(sum(exam_items.number_end - exam_items.number_start + 1), 0) from exam_items'
            .' inner join exam_parts on exam_parts.id = exam_items.exam_part_id'
            .' inner join exam_sections on exam_sections.id = exam_parts.exam_section_id'
            .' where exam_sections.exam_version_id = exam_attempts.exam_version_id and exam_items.number_start is not null)';

        return ExamAttempt::query()->where('user_id', $user->id)->where('status', AttemptStatus::SUBMITTED->value)
            ->whereRaw("$total > 0")
            ->whereRaw("$answered * 100 >= ? * $total", [(int) config('vocabulary.exam_xp.min_answered_pct', 50)])
            ->count();
    }

    /**
     * The learner's qualifying attempts, optionally submitted within [from, to).
     *
     * @return Collection<int, ExamAttempt>
     */
    public function qualifying(User $user, ?CarbonImmutable $from = null, ?CarbonImmutable $to = null): Collection
    {
        return ExamAttempt::query()->where('user_id', $user->id)->where('status', AttemptStatus::SUBMITTED->value)
            ->when($from, fn ($q) => $q->where('submitted_at', '>=', $from->utc()))
            ->when($to, fn ($q) => $q->where('submitted_at', '<', $to->utc()))
            ->with('version.set')->get()->filter(fn (ExamAttempt $a) => $this->qualifies($a))->values();
    }

    /**
     * Listening and Reading covered by the attempts: a full test covers both.
     *
     * @param  Collection<int, ExamAttempt>  $attempts
     * @return list<string>
     */
    public function skillsPractised(Collection $attempts): array
    {
        $wanted = [Skill::LISTENING->value, Skill::READING->value];
        $found = [];
        foreach ($attempts as $attempt) {
            if ($attempt->mode === ExamMode::FULL_MOCK) {
                return $wanted;
            }
            $found[] = $attempt->version->set->skill?->value;
        }

        return array_values(array_intersect($wanted, $found));
    }
}
