<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ResultStatus;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Exceptions\ApiProblemException;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Attempt lifecycle outside start and answer writes (EXAM_ENGINE_ARCHITECTURE sections 5-7): owner-scoped lookup,
 * lazy expiry, the single place that ends an attempt (finalize: grade + scoring record + status, always inside the
 * attempt row lock), single-writer takeover, and the student-safe views.
 */
class AttemptStateService
{
    public function __construct(
        private readonly ListeningScoringService $scoring,
        private readonly AttemptContentService $content,
        private readonly EntitlementService $entitlements,
    ) {}

    /** The user's own attempt (404 for anyone else's) with lazy expiry applied. */
    public function find(User $user, string $publicId): ExamAttempt
    {
        $attempt = ExamAttempt::query()->where('user_id', $user->id)->where('public_id', $publicId)->firstOrFail();

        return $this->expireIfDue($attempt);
    }

    /** `POST resume`: this tab/device becomes the only writer. An ended attempt claims nothing. */
    public function claim(ExamAttempt $attempt, string $clientId): ExamAttempt
    {
        return DB::transaction(function () use ($attempt, $clientId) {
            $locked = $this->lock($attempt);
            if ($locked->status === AttemptStatus::IN_PROGRESS && ! $locked->isPastGrace()) {
                $this->assertStillEntitled($locked);
                $locked->forceFill(['active_client_id' => $clientId, 'last_activity_at' => now()])->save();
            }

            return $locked;
        });
    }

    /** @throws ApiProblemException 409 attempt_taken_over when another client resumed the attempt */
    public function assertActiveClient(ExamAttempt $attempt, ?string $clientId): void
    {
        if ($clientId === null || $attempt->active_client_id !== $clientId) {
            throw ApiProblemException::conflict('attempt_taken_over', 'This attempt was continued in another window or device. Reload to continue here.');
        }
    }

    /**
     * A gate-only attempt (snapshot `entitlement.cost` 0, e.g. Practice, started on a paid gate and not on a trial) has no credit paid at start, so the gate is
     * re-checked wherever the attempt keeps consuming resources (resume, audio grant): a lapsed user gets 403
     * `entitlement_required`, as at start. Paid attempts (cost >= 1) were charged once and are not re-checked, and
     * submit/result never call this, so a student can always finish and see the result of what they started.
     *
     * @throws ApiProblemException 403 entitlement_required
     */
    public function assertStillEntitled(ExamAttempt $attempt): void
    {
        if ((int) ($attempt->config_snapshot['entitlement']['cost'] ?? 0) >= 1 || $attempt->entitlement_usage_id !== null) {
            return; // already charged (credit or trial attempt)
        }
        if (! $this->entitlements->canAccess($attempt->user, AttemptStartService::featureFor($attempt->mode, $attempt->version->set->skill), 0)) {
            throw AttemptStartService::entitlementRequired();
        }
    }

    /** 409 for a write to an ended attempt: expiry has its own reason so the player can say "time is up". */
    public function closedProblem(AttemptStatus $status): ApiProblemException
    {
        return $status === AttemptStatus::EXPIRED
            ? ApiProblemException::conflict('attempt_expired', 'Time is up. Your saved answers were submitted.')
            : ApiProblemException::conflict('attempt_closed', 'This attempt has ended and can no longer change.');
    }

    /** Lazy expiry: an IN_PROGRESS attempt past `deadline_at + grace` is graded and set EXPIRED (own transaction). */
    public function expireIfDue(ExamAttempt $attempt): ExamAttempt
    {
        if ($attempt->status !== AttemptStatus::IN_PROGRESS || ! $attempt->isPastGrace()) {
            return $attempt;
        }

        return DB::transaction(function () use ($attempt) {
            $locked = $this->lock($attempt);
            if ($locked->status === AttemptStatus::IN_PROGRESS && $locked->isPastGrace()) {
                $this->finalize($locked, AttemptStatus::EXPIRED);
            }

            return $locked;
        });
    }

    /**
     * Scheduler entry (`attempts:expire`). Pass 1 grades and expires attempts past deadline + grace; pass 2 abandons
     * attempts WITHOUT a hard deadline that have been idle for `exam.attempt.idle_abandon_days` (ungraded). Every
     * attempt is isolated: a failure is reported and the sweep continues with the next row.
     *
     * @return array{expired: int, abandoned: int, failed: int}
     */
    public function sweep(): array
    {
        $out = ['expired' => 0, 'abandoned' => 0, 'failed' => 0];
        $batch = (int) config('exam.attempt.expire_batch', 200);

        ExamAttempt::query()->where('status', AttemptStatus::IN_PROGRESS->value)->where('deadline_at', '<', now())
            ->chunkById($batch, function ($attempts) use (&$out) {
                foreach ($attempts as $attempt) {
                    $this->isolated($attempt, $out, fn () => $this->expireIfDue($attempt)->status === AttemptStatus::EXPIRED, 'expired');
                }
            });

        $days = (int) config('exam.attempt.idle_abandon_days', 7);
        if ($days > 0) {
            ExamAttempt::query()->where('status', AttemptStatus::IN_PROGRESS->value)->whereNull('deadline_at')
                ->whereRaw('COALESCE(last_activity_at, started_at) < ?', [now()->subDays($days)])
                ->chunkById($batch, function ($attempts) use (&$out) {
                    foreach ($attempts as $attempt) {
                        $this->isolated($attempt, $out, fn () => $this->abandonIfIdle($attempt), 'abandoned');
                    }
                });
        }

        return $out;
    }

    /** @param array{expired: int, abandoned: int, failed: int} $out */
    private function isolated(ExamAttempt $attempt, array &$out, \Closure $work, string $counter): void
    {
        try {
            if ($work()) {
                $out[$counter]++;
            }
        } catch (\Throwable $e) {
            $out['failed']++;
            report($e); // never logs answers: the exception carries ids and SQL state only
        }
    }

    /** Idle cut-off for a no-deadline attempt: IN_PROGRESS -> ABANDONED, no grading, no scoring record. */
    public function abandonIfIdle(ExamAttempt $attempt): bool
    {
        $days = (int) config('exam.attempt.idle_abandon_days', 7);

        return DB::transaction(function () use ($attempt, $days) {
            $locked = $this->lock($attempt);
            $lastSeen = $locked->last_activity_at ?? $locked->started_at;
            if ($days <= 0 || $locked->deadline_at !== null || ! $locked->status->canTransitionTo(AttemptStatus::ABANDONED)
                || ! $lastSeen->lessThan(now()->subDays($days))) {
                return false;
            }
            $locked->forceFill(['status' => AttemptStatus::ABANDONED])->save();

            return true;
        });
    }

    /**
     * Ends the attempt: grades, appends the AUTO scoring record and sets the terminal status. MUST run inside a
     * transaction that holds the attempt row lock; the transition guard makes a second call impossible.
     */
    public function finalize(ExamAttempt $locked, AttemptStatus $to): void
    {
        if (! $locked->status->canTransitionTo($to) || ! $to->hasResult()) {
            throw new \LogicException("Attempt {$locked->public_id} cannot go from {$locked->status->value} to {$to->value}.");
        }
        $score = $this->scoring->grade($locked);
        $now = now();

        ScoringRecord::create([
            'exam_attempt_id' => $locked->id,
            'skill' => $locked->version->set->skill,
            'scope' => ScoringScope::SKILL,
            'source' => ScoringSource::AUTO,
            'status' => ScoringStatus::VERIFIED,
            'raw_score' => $score['raw_score'],
            'raw_max' => $score['raw_max'],
            'evaluated_at' => $now,
        ]);
        $locked->forceFill([
            'status' => $to,
            'result_status' => ResultStatus::COMPLETE,
            $to === AttemptStatus::SUBMITTED ? 'submitted_at' : 'expired_at' => $now,
            'last_activity_at' => $now,
        ])->save();
    }

    /** `SELECT ... FOR UPDATE` on the attempt row (lock order: user, attempt, answers). */
    public function lock(ExamAttempt $attempt): ExamAttempt
    {
        return ExamAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
    }

    /** Student-safe content while IN_PROGRESS; null once the attempt ended (the result carries the review). */
    public function content(ExamAttempt $attempt, Request $request): ?array
    {
        return $attempt->status === AttemptStatus::IN_PROGRESS
            ? $this->content->compose($attempt->version()->first(), $request)
            : null;
    }

    /** Review of an ended attempt according to its feedback snapshot; null when `feedback.mode` is `none`. */
    public function review(ExamAttempt $attempt, Request $request): ?array
    {
        $feedback = (array) ($attempt->config_snapshot['feedback'] ?? []);
        if (($feedback['mode'] ?? 'after_submit') === 'none') {
            return null;
        }

        return $this->content->compose($attempt->version()->first(), $request, [
            'answers' => $attempt->answers()->get()->keyBy('question_id')->all(),
            'explanations' => (bool) ($feedback['explanations'] ?? false),
        ]);
    }
}
