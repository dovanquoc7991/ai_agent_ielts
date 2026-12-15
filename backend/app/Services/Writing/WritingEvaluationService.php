<?php

namespace App\Services\Writing;

use App\Enums\EvaluationStatus;
use App\Enums\ExamMode;
use App\Enums\FeedbackLanguage;
use App\Enums\QuestionType;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Jobs\EvaluateWritingJob;
use App\Models\AiConsent;
use App\Models\AiUsageCounter;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Admin\AiSettings;
use App\Support\WordCount;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Student side of Writing evaluation (SCORING_AND_ANALYTICS sections 4-7): AI-processing consent, the AI evaluation
 * request (gates, usage limits, one scoring record per Writing task), the job body, and the student-facing view that
 * separates an AI estimate from an examiner-verified result. Essay text is never logged; the AI input is text only.
 */
class WritingEvaluationService
{
    public function __construct(private readonly AiEvaluationProvider $provider) {}

    // ---------------------------------------------------------------------------------------------------------
    // Consent
    // ---------------------------------------------------------------------------------------------------------

    public function consentVersion(): string
    {
        return (string) config('exam.writing.ai.consent_version');
    }

    public function hasConsent(User $user): bool
    {
        return AiConsent::query()->where('user_id', $user->id)->where('version', $this->consentVersion())->exists();
    }

    /** @return array{version: string, consented: bool, consented_at: ?string, disclosure: array<string, string>, providers: list<array{id: string, label: string}>} */
    public function consentState(User $user): array
    {
        $consent = AiConsent::query()->where('user_id', $user->id)->where('version', $this->consentVersion())->first();
        // The disclosure names the vendor(s) that currently receive the essay (active provider and fallback, if any).
        $providers = app(AiSettings::class)->disclosureProviders();
        $names = implode(' / ', array_column($providers, 'label'));

        return [
            'version' => $this->consentVersion(),
            'consented' => $consent !== null,
            'consented_at' => $consent?->consented_at?->toIso8601String(),
            'disclosure' => array_map(fn ($text) => str_replace(':provider', $names, (string) $text), (array) config('exam.writing.ai.disclosure')),
            'providers' => $providers,
        ];
    }

    public function recordConsent(User $user): void
    {
        AiConsent::query()->firstOrCreate(
            ['user_id' => $user->id, 'version' => $this->consentVersion()],
            ['consented_at' => now()],
        );
    }

    // ---------------------------------------------------------------------------------------------------------
    // Student views
    // ---------------------------------------------------------------------------------------------------------

    /**
     * One entry per answered Writing task of the attempt (result page and `GET .../writing`).
     *
     * @return list<array<string, mixed>>
     */
    public function tasks(ExamAttempt $attempt): array
    {
        $answers = $this->writingAnswers($attempt);
        if ($answers->isEmpty()) {
            return [];
        }
        $records = $this->activeRecords($attempt)->groupBy('attempt_answer_id');
        $reason = $this->attemptBlockReason($attempt);

        return $answers->map(fn (AttemptAnswer $a) => $this->present($a, $records->get($a->id, collect()), $reason))->values()->all();
    }

    /** @return array<string, mixed> */
    public function task(ExamAttempt $attempt, string $questionId): array
    {
        $answer = $this->writingAnswers($attempt)->first(fn (AttemptAnswer $a) => $a->question->public_id === $questionId);
        abort_if($answer === null, 404);
        $records = $this->activeRecords($attempt)->where('attempt_answer_id', $answer->id);

        return $this->present($answer, $records, $this->attemptBlockReason($attempt));
    }

    // ---------------------------------------------------------------------------------------------------------
    // Request and retry
    // ---------------------------------------------------------------------------------------------------------

    public function request(User $user, ExamAttempt $attempt, string $questionId, ?FeedbackLanguage $language): void
    {
        $this->assertAllowed($user, $attempt);

        $record = DB::transaction(function () use ($user, $attempt, $questionId, $language) {
            $answer = $this->lockedAnswer($attempt, $questionId);
            $existing = ScoringRecord::query()->where('attempt_answer_id', $answer->id)->where('status', '!=', ScoringStatus::SUPERSEDED->value)
                ->where(fn ($q) => $q->where('source', ScoringSource::AI->value)->orWhere('status', ScoringStatus::VERIFIED->value))->first();
            if ($existing !== null) {
                throw ApiProblemException::conflict(
                    $existing->source === ScoringSource::EXAMINER ? 'evaluation_verified' : 'evaluation_exists',
                    $existing->evaluation_status === EvaluationStatus::FAILED ? 'The evaluation failed. Use retry.' : 'This task already has an evaluation.',
                );
            }
            $this->reserveUsage($user);

            return ScoringRecord::create([
                'exam_attempt_id' => $attempt->id,
                'attempt_answer_id' => $answer->id,
                'skill' => Skill::WRITING,
                'scope' => ScoringScope::SECTION,
                'source' => ScoringSource::AI,
                'status' => ScoringStatus::PENDING,
                'feedback_language' => $language ?? $this->defaultLanguage($user),
                'rubric_version' => (string) config('exam.writing.rubric_version'),
                'evaluation_status' => EvaluationStatus::PENDING,
            ]);
        });

        EvaluateWritingJob::dispatch($record->id);
    }

    public function retry(User $user, ExamAttempt $attempt, string $questionId): void
    {
        $this->assertAllowed($user, $attempt);

        $record = DB::transaction(function () use ($user, $attempt, $questionId) {
            $answer = $this->lockedAnswer($attempt, $questionId);
            $record = ScoringRecord::query()->where('attempt_answer_id', $answer->id)->where('source', ScoringSource::AI->value)
                ->where('status', ScoringStatus::PENDING->value)->where('evaluation_status', EvaluationStatus::FAILED->value)
                ->lockForUpdate()->first();
            if ($record === null) {
                throw ApiProblemException::conflict('nothing_to_retry', 'There is no failed evaluation to retry for this task.');
            }
            $this->reserveUsage($user);
            $record->forceFill(['evaluation_status' => EvaluationStatus::PENDING, 'error_code' => null])->save();

            return $record;
        });

        EvaluateWritingJob::dispatch($record->id);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Job body
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Runs one evaluation. A retryable provider error puts the record back to PENDING and rethrows so the queue
     * retries with backoff (EvaluateWritingJob::failed() ends it as FAILED). A permanent error ends it as FAILED.
     *
     * @throws AiProviderException
     */
    public function process(int $recordId): void
    {
        $record = DB::transaction(function () use ($recordId) {
            $r = ScoringRecord::query()->whereKey($recordId)->lockForUpdate()->first();
            if ($r === null || $r->source !== ScoringSource::AI || $r->status === ScoringStatus::SUPERSEDED
                || ! in_array($r->evaluation_status, [EvaluationStatus::PENDING, EvaluationStatus::PROCESSING], true)) {
                return null;
            }
            $r->forceFill(['evaluation_status' => EvaluationStatus::PROCESSING, 'evaluation_attempts' => $r->evaluation_attempts + 1])->save();

            return $r;
        });
        if ($record === null) {
            return;
        }

        $answer = AttemptAnswer::query()->with('question.group', 'attempt')->find($record->attempt_answer_id);
        $text = $answer?->text();
        if ($answer === null || $text === null || ! $this->hasConsent(User::withTrashed()->findOrFail($answer->attempt->user_id))) {
            $this->markFailed($record->id, $text === null ? 'no_answer' : 'consent_missing'); // nothing is sent

            return;
        }

        $started = microtime(true);
        try {
            $clean = $this->validated($this->provider->evaluate([
                'task_type' => $this->taskLabel($answer->question->group->question_type),
                'task_prompt' => (string) ($answer->question->payload['prompt'] ?? ''),
                'essay' => $text,
                'language' => $record->feedback_language->value,
                'min_words' => $this->minWords($answer),
            ]));
        } catch (AiProviderException $e) {
            Log::warning('writing_ai_evaluation_error', [
                'scoring_record' => $record->public_id, 'code' => $e->errorCode, 'retryable' => $e->retryable,
                'attempts' => $record->evaluation_attempts, 'ms' => (int) ((microtime(true) - $started) * 1000),
            ]);
            if (! $e->retryable) {
                $this->markFailed($record->id, $e->errorCode);

                return;
            }
            ScoringRecord::query()->whereKey($record->id)->where('evaluation_status', EvaluationStatus::PROCESSING->value)
                ->update(['evaluation_status' => EvaluationStatus::PENDING->value, 'error_code' => $e->errorCode]);

            throw $e;
        }

        DB::transaction(function () use ($record, $clean) {
            $r = ScoringRecord::query()->whereKey($record->id)->lockForUpdate()->firstOrFail();
            $r->forceFill([
                'criteria' => $clean['criteria'],
                'band' => $clean['band'],
                'feedback' => $clean['feedback'],
                'provider' => $this->provider->name(),
                'model' => $this->provider->model(),
                'evaluation_status' => EvaluationStatus::COMPLETED,
                'error_code' => null,
                'evaluated_at' => now(),
                // An examiner may have verified the task meanwhile: the estimate is kept as history only.
                'status' => $r->status === ScoringStatus::SUPERSEDED ? ScoringStatus::SUPERSEDED : ScoringStatus::ESTIMATED,
            ])->save();
        });
    }

    /** Ends an unfinished AI evaluation as FAILED (retryable by the student). */
    public function markFailed(int $recordId, string $code): void
    {
        ScoringRecord::query()->whereKey($recordId)
            ->whereIn('evaluation_status', [EvaluationStatus::PENDING->value, EvaluationStatus::PROCESSING->value])
            ->update(['evaluation_status' => EvaluationStatus::FAILED->value, 'error_code' => Str::limit($code, 60, '')]);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Provider output is untrusted: all four criteria numeric, clamped to 0-9 half steps; the overall band is computed
     * here (never taken from the model); feedback is plain text of bounded length.
     *
     * @param  array<string, mixed>  $out
     * @return array{criteria: array<string, float>, band: float, feedback: string}
     */
    private function validated(array $out): array
    {
        $criteria = [];
        foreach (WritingRubric::CRITERIA as $key) {
            $value = $out['criteria'][$key] ?? null;
            if (! is_int($value) && ! is_float($value)) {
                throw new AiProviderException('invalid_output', true);
            }
            $criteria[$key] = WritingRubric::roundHalf((float) $value);
        }
        $feedback = $out['feedback'] ?? null;
        $feedback = is_string($feedback) ? trim(strip_tags($feedback)) : '';
        if ($feedback === '') {
            throw new AiProviderException('invalid_output', true);
        }

        return ['criteria' => $criteria, 'band' => WritingRubric::overall($criteria), 'feedback' => Str::limit($feedback, 6000, '')];
    }

    /** Throws when an AI request cannot be made for the attempt (state, Part Test gate, provider, consent). */
    private function assertAllowed(User $user, ExamAttempt $attempt): void
    {
        $reason = $this->attemptBlockReason($attempt);
        if ($reason !== null) {
            throw ApiProblemException::conflict($reason['code'], $reason['message']);
        }
        if (! $this->hasConsent($user)) {
            throw ApiProblemException::conflict('ai_consent_required', 'Agree to the AI-processing disclosure before requesting an AI evaluation.');
        }
    }

    /** @return array{code: string, message: string}|null */
    private function attemptBlockReason(ExamAttempt $attempt): ?array
    {
        if (! $attempt->status->hasResult()) {
            return ['code' => 'attempt_not_finished', 'message' => 'AI evaluation is available once the attempt has ended.'];
        }
        if ($attempt->mode === ExamMode::PART_TEST && ! config('exam.writing.ai_in_part_test')) {
            return ['code' => 'ai_not_allowed_in_part_test', 'message' => 'AI feedback is not available for a Part Test.'];
        }
        if (! app(AiSettings::class)->get('enabled') || ! $this->provider->isConfigured()) {
            return ['code' => 'ai_unavailable', 'message' => 'AI evaluation is not available right now.'];
        }

        return null;
    }

    /** Counts one request per user and month, within the per-user limit and the global cap. Run inside a transaction. */
    private function reserveUsage(User $user): void
    {
        $period = now('UTC')->format('Y-m');
        AiUsageCounter::query()->insertOrIgnore(['user_id' => $user->id, 'period' => $period, 'request_count' => 0, 'created_at' => now(), 'updated_at' => now()]);
        $counter = AiUsageCounter::query()->where('user_id', $user->id)->where('period', $period)->lockForUpdate()->firstOrFail();

        if ($counter->request_count >= app(AiSettings::class)->get('monthly_user_limit')) {
            throw new ApiProblemException(429, 'You have used your AI evaluations for this month.', 'ai_user_limit_reached');
        }
        if ((int) AiUsageCounter::query()->where('period', $period)->sum('request_count') >= app(AiSettings::class)->get('monthly_global_cap')) {
            throw new ApiProblemException(503, 'AI evaluation is at capacity this month.', 'ai_capacity_reached');
        }
        $counter->increment('request_count');
    }

    private function defaultLanguage(User $user): FeedbackLanguage
    {
        return FeedbackLanguage::tryFrom((string) $user->locale) ?? FeedbackLanguage::EN;
    }

    private function lockedAnswer(ExamAttempt $attempt, string $questionId): AttemptAnswer
    {
        $answer = $this->writingAnswers($attempt)->first(fn (AttemptAnswer $a) => $a->question->public_id === $questionId);
        abort_if($answer === null, 404);

        return AttemptAnswer::query()->whereKey($answer->id)->lockForUpdate()->firstOrFail();
    }

    /** @return Collection<int, AttemptAnswer> answered Writing tasks with question and group loaded */
    private function writingAnswers(ExamAttempt $attempt): Collection
    {
        $types = array_map(fn (QuestionType $t) => $t->value, array_filter(QuestionType::cases(), fn (QuestionType $t) => $t->family() === QuestionType::FAMILY_WRITING));

        return AttemptAnswer::query()->where('exam_attempt_id', $attempt->id)->whereNotNull('answer')
            ->whereHas('question.group', fn ($q) => $q->whereIn('question_type', $types))
            ->with('question.group')->orderBy('id')->get();
    }

    /** @return Collection<int, ScoringRecord> non-superseded Writing records of the attempt */
    private function activeRecords(ExamAttempt $attempt): Collection
    {
        return ScoringRecord::query()->where('exam_attempt_id', $attempt->id)->whereNotNull('attempt_answer_id')
            ->where('status', '!=', ScoringStatus::SUPERSEDED->value)->with('examinerFeedback')->orderBy('id')->get();
    }

    /**
     * @param  Collection<int, ScoringRecord>  $records
     * @param  array{code: string, message: string}|null  $blocked
     * @return array<string, mixed>
     */
    private function present(AttemptAnswer $a, Collection $records, ?array $blocked): array
    {
        $ai = $records->where('source', ScoringSource::AI)->last();
        $verified = $records->where('source', ScoringSource::EXAMINER)->where('status', ScoringStatus::VERIFIED)->last();
        $failed = $ai?->evaluation_status === EvaluationStatus::FAILED;
        $words = (int) ($a->word_count ?? WordCount::of($a->text()));
        $min = $this->minWords($a);

        return [
            'question_id' => $a->question->public_id,
            'task_type' => $a->question->group->question_type->value,
            'word_count' => $words,
            'min_words' => $min,
            'meets_min_words' => $words >= $min,
            // Headline: verified > AI estimate > AI job state > nothing requested.
            'status' => $verified !== null ? 'VERIFIED' : ($ai === null ? 'NOT_REQUESTED' : ($ai->evaluation_status === EvaluationStatus::COMPLETED ? 'ESTIMATED' : $ai->evaluation_status->value)),
            'can_request' => $blocked === null && $ai === null && $verified === null,
            'can_retry' => $blocked === null && $failed && $verified === null,
            'unavailable_reason' => $blocked['code'] ?? null,
            'estimate' => $ai === null || $verified !== null ? null : [
                'label' => 'ESTIMATE',
                'status' => $ai->evaluation_status->value,
                'error_code' => $failed ? $ai->error_code : null,
                'message' => $failed ? 'The AI evaluation could not be completed. Your submission is saved; try again.' : null,
                'band' => $ai->band !== null ? (float) $ai->band : null,
                'criteria' => $ai->criteria,
                'feedback' => $ai->feedback,
                'feedback_language' => $ai->feedback_language?->value,
                'evaluated_at' => $ai->evaluated_at?->toIso8601String(),
            ],
            'verified' => $verified === null ? null : [
                'label' => 'VERIFIED',
                'band' => $verified->band !== null ? (float) $verified->band : null,
                'criteria' => $verified->criteria,
                'comment' => $verified->examinerFeedback->last()?->comment,
                'evaluated_at' => $verified->evaluated_at?->toIso8601String(),
            ],
        ];
    }

    public function minWords(AttemptAnswer $a): int
    {
        $group = $a->question->group;
        $default = (int) config('exam.writing.min_words.'.($group->question_type === QuestionType::WRITING_TASK_2 ? 'TASK_2' : 'TASK_1'));

        return (int) ($group->payload['min_words'] ?? $default);
    }

    private function taskLabel(QuestionType $type): string
    {
        return match ($type) {
            QuestionType::WRITING_TASK_2 => 'Writing Task 2',
            QuestionType::WRITING_TASK_1_GENERAL => 'General Training Writing Task 1',
            default => 'Academic Writing Task 1',
        };
    }
}
