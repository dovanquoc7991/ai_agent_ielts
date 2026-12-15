<?php

namespace App\Services\Writing;

use App\Enums\ResultStatus;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ExaminerFeedback;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\WordCount;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin (examiner) side of Writing evaluation: the queue, opening a submission, and scoring it. Evaluation is ADMIN-only
 * in Phase 2. Records are append-only: scoring inserts a VERIFIED record and marks the rest of the task SUPERSEDED.
 */
class WritingExaminerService
{
    public const FILTERS = ['pending', 'failed', 'ai_done', 'verified'];

    /** @return LengthAwarePaginator<ScoringRecord> */
    public function queue(string $filter, int $perPage): LengthAwarePaginator
    {
        $query = ScoringRecord::query()->where('skill', Skill::WRITING->value)->whereNotNull('attempt_answer_id')
            ->with(['attempt.user', 'attempt.version.set', 'answer.question.group']);

        match ($filter) {
            // Awaiting an examiner: the placeholder created at submit.
            'pending' => $query->where('source', ScoringSource::EXAMINER->value)->where('status', ScoringStatus::PENDING->value)->orderBy('id'),
            'failed' => $query->where('source', ScoringSource::AI->value)->where('evaluation_status', 'FAILED')
                ->where('status', '!=', ScoringStatus::SUPERSEDED->value)->orderByDesc('id'),
            'ai_done' => $query->where('source', ScoringSource::AI->value)->where('status', ScoringStatus::ESTIMATED->value)->orderByDesc('id'),
            'verified' => $query->where('source', ScoringSource::EXAMINER->value)->where('status', ScoringStatus::VERIFIED->value)->orderByDesc('id'),
        };

        return $query->paginate($perPage)->withQueryString();
    }

    /** A Writing record by public id (any record of the task identifies the submission); 404 otherwise. */
    public function find(string $publicId): ScoringRecord
    {
        return ScoringRecord::query()->where('public_id', $publicId)->where('skill', Skill::WRITING->value)
            ->whereNotNull('attempt_answer_id')->firstOrFail();
    }

    /**
     * Full submission for the examiner: essay, prompt and every record of the task. Reading is audited.
     *
     * @return array<string, mixed>
     */
    public function open(ScoringRecord $record, User $admin, Request $request): array
    {
        $answer = AttemptAnswer::query()->with(['question.group', 'attempt.user', 'attempt.version.set'])->findOrFail($record->attempt_answer_id);
        $records = ScoringRecord::query()->where('attempt_answer_id', $answer->id)->with(['examinerFeedback.examiner', 'evaluator'])->orderBy('id')->get();
        AuditLogger::recordFor('writing.opened', $record, $admin, ['attempt' => $answer->attempt->public_id], [], $request);

        return [
            'submission_id' => $record->public_id,
            'attempt_id' => $answer->attempt->public_id,
            'mode' => $answer->attempt->mode->value,
            'exam' => ['title' => $answer->attempt->version->set->title],
            'student' => ['id' => $answer->attempt->user_id, 'name' => $answer->attempt->user->name],
            'task' => [
                'question_id' => $answer->question->public_id,
                'task_type' => $answer->question->group->question_type->value,
                'prompt' => $answer->question->payload['prompt'] ?? null,
                'image_asset_id' => $answer->question->group->payload['image_asset_id'] ?? null,
                'min_words' => $answer->question->group->payload['min_words'] ?? null,
            ],
            'essay' => $answer->text(),
            'word_count' => $answer->word_count ?? WordCount::of($answer->text()),
            'submitted_at' => $answer->attempt->submitted_at?->toIso8601String(),
            'records' => $records->map(fn (ScoringRecord $r) => $this->presentRecord($r))->values()->all(),
        ];
    }

    /**
     * Records the examiner's criterion bands and comment as the VERIFIED result of the task. Every other live record of
     * the task (placeholder, AI estimate, an earlier verification) becomes SUPERSEDED and is kept as history.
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
                'skill' => Skill::WRITING,
                'scope' => ScoringScope::SECTION,
                'source' => ScoringSource::EXAMINER,
                'status' => ScoringStatus::VERIFIED,
                'supersedes_id' => $live->last()?->id,
                'criteria' => $criteria,
                'band' => WritingRubric::overall($criteria),
                'rubric_version' => (string) config('exam.writing.rubric_version'),
                'evaluator_id' => $admin->id,
                'claimed_at' => $now,
                'evaluated_at' => $now,
            ]);
            ScoringRecord::query()->whereKey($live->pluck('id')->all())->update(['status' => ScoringStatus::SUPERSEDED->value]);
            if ($comment !== null && $comment !== '') {
                ExaminerFeedback::create(['scoring_record_id' => $new->id, 'examiner_id' => $admin->id, 'comment' => $comment]);
            }

            // Result is COMPLETE once no Writing task of the attempt still waits for an examiner.
            $waiting = ScoringRecord::query()->where('exam_attempt_id', $answer->exam_attempt_id)->where('source', ScoringSource::EXAMINER->value)
                ->where('status', ScoringStatus::PENDING->value)->whereNotNull('attempt_answer_id')->exists();
            if (! $waiting) {
                ExamAttempt::query()->whereKey($answer->exam_attempt_id)->where('result_status', ResultStatus::PARTIAL->value)
                    ->update(['result_status' => ResultStatus::COMPLETE->value]);
            }
            $new->setRelation('previous', $live->where('source', ScoringSource::EXAMINER)->where('status', ScoringStatus::VERIFIED)->last());

            return $new;
        });

        AuditLogger::recordFor('writing.verified', $new, $admin, [
            'band' => (float) $new->band, 'criteria' => $criteria, 'has_comment' => $comment !== null && $comment !== '',
        ], $new->previous ? ['band' => (float) $new->previous->band, 'criteria' => $new->previous->criteria] : [], $request, true);

        return $new;
    }

    /** @return array<string, mixed> */
    public function presentRecord(ScoringRecord $r): array
    {
        return [
            'id' => $r->public_id,
            'source' => $r->source->value,
            'status' => $r->status->value,
            'evaluation_status' => $r->evaluation_status?->value,
            'error_code' => $r->error_code,
            'band' => $r->band !== null ? (float) $r->band : null,
            'criteria' => $r->criteria,
            'feedback' => $r->feedback,
            'feedback_language' => $r->feedback_language?->value,
            'rubric_version' => $r->rubric_version,
            'provider' => $r->provider,
            'model' => $r->model,
            'evaluator' => $r->evaluator ? ['id' => $r->evaluator->id, 'name' => $r->evaluator->name] : null,
            'examiner_comments' => $r->examinerFeedback->map(fn (ExaminerFeedback $f) => ['comment' => $f->comment, 'created_at' => $f->created_at?->toIso8601String()])->values()->all(),
            'created_at' => $r->created_at?->toIso8601String(),
            'evaluated_at' => $r->evaluated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> one queue row */
    public function presentQueueItem(ScoringRecord $r): array
    {
        $answer = $r->answer;

        return [
            'id' => $r->public_id,
            'source' => $r->source->value,
            'status' => $r->status->value,
            'evaluation_status' => $r->evaluation_status?->value,
            'error_code' => $r->error_code,
            'band' => $r->band !== null ? (float) $r->band : null,
            'attempt_id' => $r->attempt->public_id,
            'exam_title' => $r->attempt->version->set->title,
            'mode' => $r->attempt->mode->value,
            'student' => ['id' => $r->attempt->user_id, 'name' => $r->attempt->user->name],
            'task_type' => $answer->question->group->question_type->value,
            'word_count' => $answer->word_count,
            'submitted_at' => $r->attempt->submitted_at?->toIso8601String(),
            'created_at' => $r->created_at?->toIso8601String(),
            'evaluated_at' => $r->evaluated_at?->toIso8601String(),
        ];
    }
}
