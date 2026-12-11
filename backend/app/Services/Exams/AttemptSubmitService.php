<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Models\ExamAttempt;
use App\Services\Gamification\ActivityRewards;
use Illuminate\Support\Facades\DB;

/**
 * Duplicate-safe submit (EXAM_ENGINE_ARCHITECTURE section 7). Everything happens under `SELECT ... FOR UPDATE` on the
 * attempt row, so a double click, two tabs or a race with the expiry sweep end the attempt exactly once; a repeat
 * returns the stored result and never grades or writes a second scoring record.
 */
class AttemptSubmitService
{
    public function __construct(
        private readonly AttemptStateService $state,
        private readonly AnswerSaveService $answers,
        private readonly ActivityRewards $rewards,
    ) {}

    /**
     * @param  list<array<string, mixed>>  $items  optional final answer batch (same rules as autosave)
     * @param  array<string, mixed>|null  $lastPosition
     * @return array{attempt: ExamAttempt, replayed: bool}
     */
    public function submit(ExamAttempt $attempt, ?string $clientId, array $items, ?array $lastPosition): array
    {
        $prepared = $items === [] ? [] : $this->answers->prepare($attempt, $items);

        $outcome = DB::transaction(function () use ($attempt, $clientId, $prepared, $items, $lastPosition) {
            $locked = $this->state->lock($attempt);

            if ($locked->status === AttemptStatus::IN_PROGRESS && $locked->isPastGrace()) {
                $this->state->finalize($locked, AttemptStatus::EXPIRED);
            } elseif ($locked->status === AttemptStatus::IN_PROGRESS) {
                // A final batch is a write: it needs the active client (the request makes client_id required then).
                if ($clientId !== null || $items !== []) {
                    $this->state->assertActiveClient($locked, $clientId);
                }
                $this->answers->apply($locked, $prepared);
                $this->answers->markCounted($locked); // a submit always counts toward the monthly quota (ADR-018)
                if ($lastPosition !== null) {
                    $locked->last_position = $lastPosition;
                }
                $this->state->finalize($locked, AttemptStatus::SUBMITTED);

                return ['attempt' => $locked, 'replayed' => false, 'conflict' => null];
            }

            if (! $locked->status->hasResult()) {
                return ['attempt' => $locked, 'replayed' => true, 'conflict' => AttemptStatus::VOIDED];
            }

            // Already ended (earlier submit, expiry sweep or the expiry just applied above): replay the stored result.
            // Final answers that could not be applied to an EXPIRED attempt are reported, not dropped silently.
            $unapplied = $locked->status === AttemptStatus::EXPIRED && $items !== [];

            return ['attempt' => $locked, 'replayed' => true, 'conflict' => $unapplied ? AttemptStatus::EXPIRED : null];
        }, 3); // deadlock retries (a no-op when nested in a caller's transaction)

        if ($outcome['conflict'] !== null) {
            throw $this->state->closedProblem($outcome['conflict']);
        }

        if (! $outcome['replayed']) {
            $this->rewards->examSubmitted($outcome['attempt']);
        }

        return ['attempt' => $outcome['attempt'], 'replayed' => $outcome['replayed']];
    }
}
