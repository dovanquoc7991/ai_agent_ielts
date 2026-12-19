<?php

namespace App\Services\Speaking;

use App\Enums\RecordingStatus;
use App\Enums\ResultStatus;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ExaminerFeedback;
use App\Models\ScoringRecord;
use App\Models\SpeakingRecording;
use App\Models\User;
use App\Services\Writing\WritingExaminerService;
use App\Support\AuditLogger;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin (examiner) side of Speaking evaluation, same record pattern as Writing: one PENDING placeholder per spoken
 * question, a VERIFIED examiner record supersedes the rest. ADMIN-only in Phase 2; AI evaluation is deferred.
 */
class SpeakingExaminerService
{
    /** `failed` = still waiting for an examiner but no take finished uploading (the upload-failure list). */
    public const FILTERS = ['pending', 'failed', 'verified'];

    public function __construct(
        private readonly WritingExaminerService $records,
        private readonly RecordingService $recordings,
    ) {}

    /** @return LengthAwarePaginator<ScoringRecord> */
    public function queue(string $filter, int $perPage): LengthAwarePaginator
    {
        $query = ScoringRecord::query()->where('skill', Skill::SPEAKING->value)->whereNotNull('attempt_answer_id')
            ->where('source', ScoringSource::EXAMINER->value)->with(['attempt.user', 'attempt.version.set', 'answer.question.group']);
        $pending = fn ($q) => $q->where('status', ScoringStatus::PENDING->value);

        match ($filter) {
            'pending' => $pending($query)->orderBy('id'),
            'failed' => $pending($query)->whereNotExists(fn ($q) => $q->selectRaw('1')->from('speaking_recordings as sr')
                ->join('attempt_answers as aa', 'aa.id', '=', 'scoring_records.attempt_answer_id')
                ->whereColumn('sr.exam_attempt_id', 'scoring_records.exam_attempt_id')->whereColumn('sr.question_id', 'aa.question_id')
                ->where('sr.status', RecordingStatus::COMPLETE->value))->orderBy('id'),
            'verified' => $query->where('status', ScoringStatus::VERIFIED->value)->orderByDesc('id'),
        };

        return $query->paginate($perPage)->withQueryString();
    }

    /** A Speaking record by public id (any record of the question identifies the submission); 404 otherwise. */
    public function find(string $publicId): ScoringRecord
    {
        return ScoringRecord::query()->where('public_id', $publicId)->where('skill', Skill::SPEAKING->value)
            ->whereNotNull('attempt_answer_id')->firstOrFail();
    }

    /** The take an examiner evaluates: the latest COMPLETE one, else the latest take that kept any audio. */
    public function evaluatedTake(AttemptAnswer $answer): ?SpeakingRecording
    {
        $takes = SpeakingRecording::query()->forAttempt($answer->exam_attempt_id)->where('question_id', $answer->question_id)->orderBy('id')->get();

        return $takes->where('status', RecordingStatus::COMPLETE)->last() ?? $takes->filter(fn ($t) => $t->path !== null)->last() ?? $takes->last();
    }

    /**
     * Full submission for the examiner: question, takes and every record of the question. Reading is audited.
     *
     * @return array<string, mixed>
     */
    public function open(ScoringRecord $record, User $admin, Request $request): array
    {
        $answer = AttemptAnswer::query()->with(['question.group', 'attempt.user', 'attempt.version.set'])->findOrFail($record->attempt_answer_id);
        $records = ScoringRecord::query()->where('attempt_answer_id', $answer->id)->with(['examinerFeedback.examiner', 'evaluator'])->orderBy('id')->get();
        $takes = SpeakingRecording::query()->forAttempt($answer->exam_attempt_id)->where('question_id', $answer->question_id)->orderBy('id')->get();
        $evaluated = $this->evaluatedTake($answer);
        AuditLogger::recordFor('speaking.opened', $record, $admin, ['attempt' => $answer->attempt->public_id], [], $request);

        $question = $answer->question;

        return [
            'submission_id' => $record->public_id,
            'attempt_id' => $answer->attempt->public_id,
            'mode' => $answer->attempt->mode->value,
            'exam' => ['title' => $answer->attempt->version->set->title],
            'student' => ['id' => $answer->attempt->user_id, 'name' => $answer->attempt->user->name],
            'task' => [
                'question_id' => $question->public_id,
                'question_type' => $question->group->question_type->value,
                'part' => SpeakingConfig::part($question->group->question_type),
                'topic' => $question->group->payload['topic'] ?? null,
                'prompt' => $question->payload['prompt'] ?? null,
                'bullets' => $question->payload['bullets'] ?? null,
            ],
            'recording' => $evaluated === null ? null : $this->presentTake($evaluated, $evaluated->id),
            'takes' => $takes->map(fn (SpeakingRecording $t) => $this->presentTake($t, $evaluated?->id))->values()->all(),
            'submitted_at' => $answer->attempt->submitted_at?->toIso8601String(),
            'records' => $records->map(fn (ScoringRecord $r) => $this->records->presentRecord($r))->values()->all(),
        ];
    }

    /**
     * Records the examiner's criterion bands and comment as the VERIFIED result of the question; the other live records
     * become SUPERSEDED history.
     *
     * @param  array<string, float>  $criteria
     */
    public function score(ScoringRecord $target, User $admin, array $criteria, ?string $comment, Request $request): ScoringRecord
    {
        $new = DB::transaction(function () use ($target, $admin, $criteria, $comment) {
            $answer = AttemptAnswer::query()->whereKey($target->attempt_answer_id)->lockForUpdate()->firstOrFail();
            $live = ScoringRecord::query()->where('attempt_answer_id', $answer->id)->where('status', '!=', ScoringStatus::SUPERSEDED->value)
                ->lockForUpdate()->orderBy('id')->get();

            $now = now();
            $new = ScoringRecord::create([
                'exam_attempt_id' => $answer->exam_attempt_id,
                'attempt_answer_id' => $answer->id,
                'skill' => Skill::SPEAKING,
                'scope' => ScoringScope::SECTION,
                'source' => ScoringSource::EXAMINER,
                'status' => ScoringStatus::VERIFIED,
                'supersedes_id' => $live->last()?->id,
                'criteria' => $criteria,
                'band' => SpeakingRubric::overall($criteria),
                'rubric_version' => (string) config('exam.speaking.rubric_version'),
                'evaluator_id' => $admin->id,
                'claimed_at' => $now,
                'evaluated_at' => $now,
            ]);
            ScoringRecord::query()->whereKey($live->pluck('id')->all())->update(['status' => ScoringStatus::SUPERSEDED->value]);
            if ($comment !== null && $comment !== '') {
                ExaminerFeedback::create(['scoring_record_id' => $new->id, 'examiner_id' => $admin->id, 'comment' => $comment]);
            }

            $waiting = ScoringRecord::query()->where('exam_attempt_id', $answer->exam_attempt_id)->where('source', ScoringSource::EXAMINER->value)
                ->where('status', ScoringStatus::PENDING->value)->whereNotNull('attempt_answer_id')->exists();
            if (! $waiting) {
                ExamAttempt::query()->whereKey($answer->exam_attempt_id)->where('result_status', ResultStatus::PARTIAL->value)
                    ->update(['result_status' => ResultStatus::COMPLETE->value]);
            }
            $new->setRelation('previous', $live->where('source', ScoringSource::EXAMINER)->where('status', ScoringStatus::VERIFIED)->last());

            return $new;
        });

        AuditLogger::recordFor('speaking.verified', $new, $admin, [
            'band' => (float) $new->band, 'criteria' => $criteria, 'has_comment' => $comment !== null && $comment !== '',
        ], $new->previous ? ['band' => (float) $new->previous->band, 'criteria' => $new->previous->criteria] : [], $request, true);

        return $new;
    }

    /** Admin playback grant for a recording; audited as `recording.accessed`. @return array{url: string, expires_at: string, mime_type: string, duration_ms: ?int} */
    public function playback(SpeakingRecording $recording, User $admin, Request $request): array
    {
        $grant = $this->recordings->grantPlayback($recording, true);
        AuditLogger::recordFor('recording.accessed', $recording, $admin, [], [], $request, true);

        return $grant;
    }

    /** @return array<string, mixed> */
    private function presentTake(SpeakingRecording $t, ?int $evaluatedId): array
    {
        return [
            'id' => $t->public_id,
            'take_no' => $t->take_no,
            'status' => $t->status->value,
            'mime_type' => $t->mime_type,
            'duration_ms' => $t->duration_ms,
            'size_bytes' => $t->size_bytes,
            'failure_code' => $t->failure_code,
            'can_play' => $this->recordings->playable($t, true),
            'evaluated' => $t->id === $evaluatedId,
            'retain_until' => $t->retain_until?->toIso8601String(),
            'deleted_at' => $t->deleted_at?->toIso8601String(),
            'deleted_reason' => $t->deleted_reason?->value,
            'created_at' => $t->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> one queue row */
    public function presentQueueItem(ScoringRecord $r): array
    {
        $answer = $r->answer;
        $take = $this->evaluatedTake($answer);
        $type = $answer->question->group->question_type;

        return [
            'id' => $r->public_id,
            'status' => $r->status->value,
            'band' => $r->band !== null ? (float) $r->band : null,
            'attempt_id' => $r->attempt->public_id,
            'exam_title' => $r->attempt->version->set->title,
            'mode' => $r->attempt->mode->value,
            'student' => ['id' => $r->attempt->user_id, 'name' => $r->attempt->user->name],
            'question_type' => $type->value,
            'part' => SpeakingConfig::part($type),
            'recording_status' => $take?->status->value,
            'duration_ms' => $take?->duration_ms,
            'submitted_at' => $r->attempt->submitted_at?->toIso8601String(),
            'created_at' => $r->created_at?->toIso8601String(),
            'evaluated_at' => $r->evaluated_at?->toIso8601String(),
        ];
    }
}
