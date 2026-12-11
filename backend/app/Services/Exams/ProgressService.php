<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\DailyActivity;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Gamification\StreakCalculator;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Basic learner progress (ADR-018, available to every signed-in learner): own attempts only, VOIDED excluded. Days are
 * local dates in `exam.quota_timezone` (Vietnam time), bucketed in PHP. Every attempt of the range is bucketed by its
 * `started_at`. Scores come from the latest VERIFIED (non-superseded) record per skill of each ended attempt.
 */
class ProgressService
{
    public const RANGES = ['week', 'month', 'quarter', 'all'];

    /** Study time cap of an attempt without a hard deadline. */
    private const NO_DEADLINE_CAP_SECONDS = 3 * 3600;

    private const BY_DAY_MAX_DAYS = 365;

    private const STREAK_LOOKBACK_DAYS = 400;

    private const HISTORY_SIZE = 10;

    /** @return array<string, mixed> */
    public function summary(User $user, string $range): array
    {
        $tz = (string) config('exam.quota_timezone', 'Asia/Ho_Chi_Minh');
        $now = CarbonImmutable::now($tz);
        $today = $now->startOfDay();
        [$from, $previousFrom] = $this->window($range, $today);
        $byDayFrom = $from ?? $today->subDays(self::BY_DAY_MAX_DAYS - 1);

        $attempts = $this->ownAttempts($user)
            ->when($from !== null, fn ($q) => $q->where('started_at', '>=', $from->utc()))
            ->where('started_at', '<=', $now->utc())
            ->with(['version.set', 'scoringRecords'])
            ->orderByDesc('started_at')->orderByDesc('id')->get();
        $ended = $attempts->filter(fn (ExamAttempt $a) => $a->status->hasResult());

        $previousCount = $previousFrom === null ? null : $this->ownAttempts($user)
            ->whereIn('status', [AttemptStatus::SUBMITTED->value, AttemptStatus::EXPIRED->value])
            ->where('started_at', '>=', $previousFrom->utc())->where('started_at', '<', $from->utc())->count();

        return [
            'range' => $range,
            'from' => $from?->toIso8601String(),
            'to' => $now->toIso8601String(),
            'timezone' => $tz,
            'tests_taken' => ['count' => $ended->count(), 'previous' => $previousCount],
            'latest_band' => $this->latestBand($user, $ended),
            'skills' => $this->skills($ended, $tz),
            'study' => $this->study($user, $attempts, $from, $byDayFrom, $today, $now, $tz),
            'history' => $attempts->take(self::HISTORY_SIZE)->map(fn (ExamAttempt $a) => $this->historyRow($a))->values()->all(),
        ];
    }

    /**
     * [from, previous period from] as local midnights. week: current Monday-based week; month / quarter: the last
     * 30 / 90 local days including today; all: no lower bound and no previous period.
     *
     * @return array{0: ?CarbonImmutable, 1: ?CarbonImmutable}
     */
    private function window(string $range, CarbonImmutable $today): array
    {
        return match ($range) {
            'week' => [$from = $today->startOfWeek(CarbonInterface::MONDAY), $from->subDays(7)],
            'quarter' => [$from = $today->subDays(89), $from->subDays(90)],
            'all' => [null, null],
            default => [$from = $today->subDays(29), $from->subDays(30)],
        };
    }

    private function ownAttempts(User $user)
    {
        return ExamAttempt::query()->where('user_id', $user->id)->where('status', '!=', AttemptStatus::VOIDED->value);
    }

    /** @return list<array{attempt: ExamAttempt, record: ScoringRecord}> skill records of the given ended attempts, newest attempt first */
    private function records(Collection $ended, ?Skill $skill = null): array
    {
        $out = [];
        foreach ($ended as $attempt) {
            foreach ($attempt->latestScores() as $record) {
                if ($skill === null || $record->skill === $skill) {
                    $out[] = ['attempt' => $attempt, 'record' => $record];
                }
            }
        }

        return $out;
    }

    private function latestBand(User $user, Collection $ended): ?array
    {
        $latest = collect($this->records($ended))->first(fn ($r) => $r['record']->band !== null);
        if ($latest === null) {
            return null;
        }
        /** @var ExamAttempt $attempt */
        $attempt = $latest['attempt'];
        $record = $latest['record'];

        // The band of the same skill on the attempt before this one (any time, not limited to the range).
        $previous = ScoringRecord::query()
            ->join('exam_attempts', 'exam_attempts.id', '=', 'scoring_records.exam_attempt_id')
            ->where('exam_attempts.user_id', $user->id)
            ->whereIn('exam_attempts.status', [AttemptStatus::SUBMITTED->value, AttemptStatus::EXPIRED->value])
            ->where('scoring_records.skill', $record->skill->value)
            ->where('scoring_records.status', ScoringStatus::VERIFIED->value)
            ->whereNotNull('scoring_records.band')
            ->where(fn ($q) => $q->where('exam_attempts.started_at', '<', $attempt->started_at)
                ->orWhere(fn ($q) => $q->where('exam_attempts.started_at', $attempt->started_at)->where('exam_attempts.id', '<', $attempt->id)))
            ->orderByDesc('exam_attempts.started_at')->orderByDesc('exam_attempts.id')->orderByDesc('scoring_records.id')
            ->value('scoring_records.band');

        return [
            'band' => (float) $record->band,
            'skill' => $record->skill->value,
            'at' => ($attempt->submitted_at ?? $attempt->expired_at)?->toIso8601String(),
            'previous' => $previous !== null ? (float) $previous : null,
        ];
    }

    /** @return list<array<string, mixed>> one entry per skill (Writing and Speaking stay empty until they are served) */
    private function skills(Collection $ended, string $tz): array
    {
        $out = [];
        foreach (Skill::cases() as $skill) {
            $rows = $this->records($ended, $skill);
            $accuracies = [];
            $days = [];
            foreach (array_reverse($rows) as ['attempt' => $attempt, 'record' => $record]) { // oldest first
                $accuracy = $this->accuracy($record);
                $date = $attempt->started_at->setTimezone($tz)->toDateString();
                $days[$date]['accuracies'] ??= [];
                if ($accuracy !== null) {
                    $accuracies[] = $accuracy;
                    $days[$date]['accuracies'][] = $accuracy;
                }
                $days[$date]['band'] = $record->band !== null ? (float) $record->band : ($days[$date]['band'] ?? null);
            }
            $latest = collect($rows)->first(fn ($r) => $r['record']->band !== null);
            $bands = collect($rows)->map(fn ($r) => $r['record']->band)->filter(fn ($b) => $b !== null)->map(fn ($b) => (float) $b);
            $out[] = [
                'skill' => $skill->value,
                'attempts' => count($rows),
                'latest_band' => $latest !== null ? (float) $latest['record']->band : null,
                'average_band' => $bands->isEmpty() ? null : round($bands->avg(), 1),
                'average_accuracy' => $accuracies === [] ? null : round(array_sum($accuracies) / count($accuracies), 4),
                'trend' => collect($days)->map(fn ($d, $date) => [
                    'date' => $date,
                    'band' => $d['band'],
                    'accuracy' => $d['accuracies'] === [] ? null : round(array_sum($d['accuracies']) / count($d['accuracies']), 4),
                ])->values()->all(),
            ];
        }

        return $out;
    }

    private function accuracy(ScoringRecord $record): ?float
    {
        return (int) $record->raw_max > 0 ? (float) $record->raw_score / (int) $record->raw_max : null;
    }

    /** @return array{total_seconds: int, streak: array{current: int, longest: int, freezes_available: int}, by_day: list<array{date: string, seconds: int, attempts: int}>} */
    private function study(User $user, Collection $attempts, ?CarbonImmutable $from, CarbonImmutable $byDayFrom, CarbonImmutable $today, CarbonImmutable $now, string $tz): array
    {
        $byDay = [];
        for ($d = $byDayFrom; $d->lessThanOrEqualTo($today); $d = $d->addDay()) {
            $byDay[$d->toDateString()] = ['date' => $d->toDateString(), 'seconds' => 0, 'attempts' => 0];
        }
        $total = 0;
        foreach ($attempts as $attempt) {
            $seconds = $this->studySeconds($attempt, $now);
            $total += $seconds;
            $date = $attempt->started_at->setTimezone($tz)->toDateString();
            if (isset($byDay[$date])) {
                $byDay[$date]['seconds'] += $seconds;
                $byDay[$date]['attempts']++;
            }
        }
        $websiteActivity = DB::table('daily_activity')->where('user_id', $user->id)
            ->when($from !== null, fn ($q) => $q->where('day_key', '>=', $from->toDateString()))
            ->where('day_key', '<=', $today->toDateString())
            ->get(['day_key', 'study_seconds']);
        foreach ($websiteActivity as $activity) {
            $seconds = (int) $activity->study_seconds;
            $total += $seconds;
            $date = (string) $activity->day_key;
            if (isset($byDay[$date])) {
                $byDay[$date]['seconds'] += $seconds;
            }
        }

        return ['total_seconds' => $total, 'streak' => $this->streak($user, $today, $tz), 'by_day' => array_values($byDay)];
    }

    /**
     * Tracked attempts (`active_seconds_tracked`): the accumulated active time. Legacy attempts: min(end - start, cap).
     * Cap = the hard time limit, else 3 hours. Legacy end = submitted / expired / last activity / now.
     */
    private function studySeconds(ExamAttempt $a, CarbonImmutable $now): int
    {
        $cap = $a->deadline_at !== null
            ? max(0, (int) $a->started_at->diffInSeconds($a->deadline_at, false))
            : self::NO_DEADLINE_CAP_SECONDS;
        if ($a->active_seconds_tracked) {
            return min((int) $a->active_seconds, $cap);
        }
        $end = $a->submitted_at ?? $a->expired_at ?? $a->last_activity_at ?? $now;

        return max(0, min((int) $a->started_at->diffInSeconds($end, false), $cap));
    }

    /**
     * The one streak (GAM-21/22): active days = local dates of exam attempts UNION local dates whose vocabulary daily goal
     * was met, over the last 400 days; freezes and the current/longest rules live in StreakCalculator.
     *
     * @return array{current: int, longest: int, freezes_available: int}
     */
    public function streak(User $user, CarbonImmutable $today, string $tz): array
    {
        $from = $today->subDays(self::STREAK_LOOKBACK_DAYS);
        $exam = $this->ownAttempts($user)->where('started_at', '>=', $from->utc())
            ->pluck('started_at')
            ->map(fn ($at) => CarbonImmutable::parse($at)->setTimezone($tz)->toDateString())->all();
        $vocab = DailyActivity::query()->where('user_id', $user->id)->where('goal_met', true)
            ->where('day_key', '>=', $from->toDateString())->pluck('day_key')
            ->map(fn ($d) => CarbonImmutable::parse($d)->toDateString())->all();

        return StreakCalculator::compute(array_merge($exam, $vocab), $today->toDateString());
    }

    private function historyRow(ExamAttempt $a): array
    {
        $records = $a->status->hasResult() ? $a->latestScores() : [];
        $set = $a->version->set;

        return [
            'attempt_id' => $a->public_id,
            'status' => $a->status->value,
            'mode' => $a->mode->value,
            'started_at' => $a->started_at->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'raw_score' => $records === [] ? null : (float) array_sum(array_map(fn ($r) => (float) $r->raw_score, $records)),
            'raw_max' => $records === [] ? null : array_sum(array_map(fn ($r) => (int) $r->raw_max, $records)),
            // Single-skill attempts only: a full mock has no OVERALL band yet.
            'band' => count($records) === 1 && $records[0]->band !== null ? (float) $records[0]->band : null,
            'exam' => [
                'title' => $set->title,
                'slug' => $set->slug,
                'skill' => $set->skill?->value,
                'kind' => $set->kind->value,
                'thumbnail_url' => ExamAdminService::thumbnailUrl($set->thumbnail_path),
            ],
        ];
    }
}
