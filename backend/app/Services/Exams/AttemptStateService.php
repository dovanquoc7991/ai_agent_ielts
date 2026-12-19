<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\QuestionType;
use App\Enums\ResultStatus;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Speaking\RecordingLock;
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
        private readonly BandEstimator $bands,
        private readonly RecordingLock $recordingLock,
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
                $locked->recordActivity(now());
                $locked->forceFill(['active_client_id' => $clientId])->save();
            }

            return $locked;
        });
    }

    /** `POST heartbeat`: counts the time since the last activity under the attempt lock (one UPDATE). IN_PROGRESS only. */
    public function heartbeat(ExamAttempt $attempt): void
    {
        $outcome = DB::transaction(function () use ($attempt) {
            $locked = $this->lock($attempt);
            if ($locked->status === AttemptStatus::IN_PROGRESS) {
                $locked->recordActivity(now());
                $locked->save();
            }

            return $locked->status;
        });
        if ($outcome !== AttemptStatus::IN_PROGRESS) {
            throw $this->closedProblem($outcome);
        }
    }

    /** @throws ApiProblemException 409 attempt_taken_over when another client resumed the attempt */
    public function assertActiveClient(ExamAttempt $attempt, ?string $clientId): void
    {
        if ($clientId === null || $attempt->active_client_id !== $clientId) {
            throw ApiProblemException::conflict('attempt_taken_over', 'This attempt was continued in another window or device. Reload to continue here.');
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
     * Closes a running attempt on the learner's request (restart): IN_PROGRESS -> ABANDONED, ungraded, no result, as
     * the idle sweep does. Locks the attempt row; join the caller's transaction.
     */
    public function abandon(ExamAttempt $attempt): void
    {
        $locked = $this->lock($attempt);
        if ($locked->status->canTransitionTo(AttemptStatus::ABANDONED)) {
            $locked->forceFill(['status' => AttemptStatus::ABANDONED])->save();
        }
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
        if ($to === AttemptStatus::SUBMITTED) {
            $locked->recordActivity($now); // the final segment
        }
        $set = $locked->version->set;

        // One SKILL record per skill of the version (a full mock has one per section skill, no OVERALL record yet),
        // each with its own raw score and the practice band estimate (stored, so history never changes).
        $perSkill = $score['skills'] ?? [];
        if ($perSkill === [] && $set->skill !== null) {
            $perSkill = [$set->skill->value => ['raw_score' => $score['raw_score'], 'raw_max' => $score['raw_max']]];
        }
        // Writing has no answer key and no raw score: its skill score is N/A until an evaluation record exists.
        unset($perSkill[Skill::WRITING->value], $perSkill[Skill::SPEAKING->value]); // Speaking likewise: N/A until an examiner verifies
        foreach ($perSkill as $skillValue => $totals) {
            $skill = Skill::from($skillValue);
            ScoringRecord::create([
                'exam_attempt_id' => $locked->id,
                'skill' => $skill,
                'scope' => ScoringScope::SKILL,
                'source' => ScoringSource::AUTO,
                'status' => ScoringStatus::VERIFIED,
                'raw_score' => $totals['raw_score'],
                'raw_max' => $totals['raw_max'],
                'band' => $this->bands->estimate($skill, $set->module, (float) $totals['raw_score'], $totals['raw_max']),
                'evaluated_at' => $now,
            ]);
        }
        $awaitsWriting = $this->openWritingEvaluations($locked);
        $awaitsSpeaking = $this->recordingLock->lock($locked, $now); // locks the takes, opens the Speaking placeholders
        $awaitsEvaluation = $awaitsWriting || $awaitsSpeaking;
        $locked->forceFill([
            'status' => $to,
            'result_status' => $awaitsEvaluation ? ResultStatus::PARTIAL : ResultStatus::COMPLETE,
            $to === AttemptStatus::SUBMITTED ? 'submitted_at' : 'expired_at' => $now,
            'last_activity_at' => $now,
        ])->save();
    }

    /**
     * One PENDING placeholder per answered Writing task: the entry of the examiner queue (SCORING_AND_ANALYTICS
     * section 5). Returns whether any exists, which keeps the attempt result PARTIAL until an examiner verifies it.
     */
    private function openWritingEvaluations(ExamAttempt $locked): bool
    {
        $types = array_map(fn (QuestionType $t) => $t->value, array_filter(QuestionType::cases(), fn (QuestionType $t) => $t->family() === QuestionType::FAMILY_WRITING));
        $answers = $locked->answers()->whereNotNull('answer')->whereHas('question.group', fn ($q) => $q->whereIn('question_type', $types))->get();
        foreach ($answers as $answer) {
            ScoringRecord::create([
                'exam_attempt_id' => $locked->id,
                'attempt_answer_id' => $answer->id,
                'skill' => Skill::WRITING,
                'scope' => ScoringScope::SECTION,
                'source' => ScoringSource::EXAMINER,
                'status' => ScoringStatus::PENDING,
            ]);
        }

        return $answers->isNotEmpty();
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

    /**
     * Review of an ended attempt according to its feedback snapshot; null when `feedback.mode` is `none`, and null
     * for an attempt that expired without ever counting against the monthly quota (below the 10% threshold,
     * ADR-018): otherwise opening an exam and letting it expire would hand out the answer key without using quota.
     * Submitted attempts always count, and attempts submitted before `counted_at` existed keep their review.
     */
    public function review(ExamAttempt $attempt, Request $request): ?array
    {
        $feedback = (array) ($attempt->config_snapshot['feedback'] ?? []);
        if (($attempt->status === AttemptStatus::EXPIRED && $attempt->counted_at === null) || ($feedback['mode'] ?? 'after_submit') === 'none') {
            return null;
        }

        return $this->content->compose($attempt->version()->first(), $request, [
            'answers' => $attempt->answers()->get()->keyBy('question_id')->all(),
            'explanations' => (bool) ($feedback['explanations'] ?? false),
        ]);
    }
}
