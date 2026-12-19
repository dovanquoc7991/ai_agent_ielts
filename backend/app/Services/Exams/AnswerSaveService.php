<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\QuestionType;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\Question;
use App\Support\WordCount;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Autosave (EXAM_ENGINE_ARCHITECTURE section 7). A batch item is applied to its question row only when its
 * `client_seq` is higher than the stored one, so retries, duplicates and reordered batches are safe no-ops. Writes
 * need the attempt IN_PROGRESS, the active client id, and `now <= deadline_at + grace`. Answers are never logged.
 */
class AnswerSaveService
{
    public function __construct(private readonly AttemptStateService $state) {}

    /**
     * @param  list<array{question_id: string, client_seq: int, value?: ?string, flagged?: bool}>  $items
     * @param  array<string, mixed>|null  $lastPosition
     * @return array{status: string, deadline_at: ?string, server_now: string, results: list<array{question_id: string, applied: bool, client_seq: int}>}
     */
    public function save(ExamAttempt $attempt, string $clientId, array $items, ?array $lastPosition): array
    {
        $prepared = $this->prepare($attempt, $items);

        $outcome = DB::transaction(function () use ($attempt, $clientId, $prepared, $lastPosition) {
            $locked = $this->state->lock($attempt);
            if ($locked->status !== AttemptStatus::IN_PROGRESS) {
                return ['closed' => $locked->status];
            }
            if ($locked->isPastGrace()) {
                $this->state->finalize($locked, AttemptStatus::EXPIRED);

                return ['closed' => AttemptStatus::EXPIRED]; // committed: the late write is rejected after the expiry sticks
            }
            $this->state->assertActiveClient($locked, $clientId);

            $results = $this->apply($locked, $prepared);
            $this->countIfThresholdReached($locked);
            $locked->recordActivity(now());
            $locked->forceFill(($lastPosition !== null ? ['last_position' => $lastPosition] : []))->save();

            return ['attempt' => $locked, 'results' => $results];
        }, 3); // deadlock retries (a no-op when nested in a caller's transaction)

        if (isset($outcome['closed'])) {
            throw $this->state->closedProblem($outcome['closed']);
        }

        return [
            'status' => $outcome['attempt']->status->value,
            'deadline_at' => $outcome['attempt']->deadline_at?->toIso8601String(),
            'server_now' => now()->toIso8601String(),
            'results' => $outcome['results'],
        ];
    }

    /**
     * Resolves and validates the batch BEFORE any lock (422 on unknown questions or values that are not an option).
     *
     * @param  list<array<string, mixed>>  $items
     * @return list<array{question: Question, seq: int, has_value: bool, value: ?string, has_flag: bool, flag: bool}>
     */
    public function prepare(ExamAttempt $attempt, array $items): array
    {
        $ids = array_values(array_unique(array_column($items, 'question_id')));
        $questions = Question::query()->select('questions.*')
            ->join('exam_items', 'exam_items.question_group_id', '=', 'questions.question_group_id')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $attempt->exam_version_id)
            ->whereIn('questions.public_id', $ids)->with('group')->get()->keyBy('public_id');

        $errors = [];
        $prepared = [];
        foreach ($items as $i => $item) {
            $question = $questions->get($item['question_id']);
            if ($question === null) {
                $errors["answers.$i.question_id"] = ['This question does not belong to the attempt.'];

                continue;
            }
            $hasValue = array_key_exists('value', $item);
            $value = null;
            if ($hasValue) {
                $value = $this->normalizeValue($question, $item['value']);
                if ($value === false) {
                    $errors["answers.$i.value"] = ['The answer is not valid for this question (not an available option, or too long).'];

                    continue;
                }
            }
            $prepared[] = [
                'question' => $question, 'seq' => (int) $item['client_seq'], 'has_value' => $hasValue, 'value' => $value,
                'has_flag' => array_key_exists('flagged', $item), 'flag' => (bool) ($item['flagged'] ?? false),
            ];
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $prepared;
    }

    /**
     * Upserts the prepared items under the caller's attempt lock.
     *
     * @param  list<array{question: Question, seq: int, has_value: bool, value: ?string, has_flag: bool, flag: bool}>  $prepared
     * @return list<array{question_id: string, applied: bool, client_seq: int}>
     */
    public function apply(ExamAttempt $locked, array $prepared): array
    {
        $now = now();
        $results = [];
        foreach ($prepared as $p) {
            $row = AttemptAnswer::query()->where('exam_attempt_id', $locked->id)->where('question_id', $p['question']->id)->first();
            if ($row !== null && $p['seq'] <= $row->client_seq) {
                $results[] = ['question_id' => $p['question']->public_id, 'applied' => false, 'client_seq' => $row->client_seq];

                continue;
            }
            $row ??= new AttemptAnswer(['exam_attempt_id' => $locked->id, 'question_id' => $p['question']->id, 'is_flagged' => false]);
            $row->client_seq = $p['seq'];
            if ($p['has_value']) {
                $row->answer = $p['value'] === null ? null : ['text' => $p['value']];
                if ($p['question']->group->question_type->family() === QuestionType::FAMILY_WRITING) {
                    $row->word_count = $p['value'] === null ? null : WordCount::of($p['value']);
                }
                $row->answered_at = $p['value'] === null ? null : $now;
            }
            if ($p['has_flag']) {
                $row->is_flagged = $p['flag'];
            }
            $row->save();
            $results[] = ['question_id' => $p['question']->public_id, 'applied' => true, 'client_seq' => $p['seq']];
        }

        return $results;
    }

    /**
     * Monthly quota (ADR-018): the attempt counts once at least `exam.quota_count_threshold` of its questions hold an
     * answer (minimum 1). Call under the attempt row lock, after the answers were written.
     */
    public function countIfThresholdReached(ExamAttempt $locked): void
    {
        if ($locked->counted_at !== null) {
            return;
        }
        $total = $locked->questionTotal();
        $needed = max(1, (int) ceil((float) config('exam.quota_count_threshold', 0.10) * $total));
        $answered = $locked->answeredCount();
        if ($answered >= $needed) {
            $this->markCounted($locked);
        }
    }

    /** Sets counted_at once: ONE guarded UPDATE (`counted_at IS NULL`), so a repeat never moves it. */
    public function markCounted(ExamAttempt $locked): void
    {
        $now = now();
        if (ExamAttempt::query()->whereKey($locked->id)->whereNull('counted_at')->update(['counted_at' => $now]) === 1) {
            $locked->setAttribute('counted_at', $now);
            $locked->syncOriginalAttribute('counted_at');
        }
    }

    /**
     * Trimmed value, null for a cleared answer, canonical option label for option-based questions, or false when the
     * value is not an allowed option.
     */
    private function normalizeValue(Question $question, mixed $raw): string|false|null
    {
        $value = is_string($raw) ? trim($raw) : '';
        if ($value === '') {
            return null;
        }
        if ($question->group->question_type->family() === QuestionType::FAMILY_SPEAKING) {
            return false; // spoken answers are recordings (POST /attempts/{id}/recordings), never text
        }
        if ($question->group->question_type->family() === QuestionType::FAMILY_WRITING) {
            return mb_strlen($value) > (int) config('exam.writing.max_chars') ? false : $value;
        }
        if (mb_strlen($value) > 500) {
            return false; // the request allows the Writing size; every other answer keeps the 500 limit
        }
        $labels = $this->allowedLabels($question);
        if ($labels === null) {
            return $value;
        }
        $tri = $question->group->question_type->family() === QuestionType::FAMILY_TRI_STATE;
        $given = strtoupper($tri ? (preg_replace('/[\s-]+/', '_', $value) ?? $value) : $value);
        foreach ($labels as $label) {
            if (strtoupper($label) === $given) {
                return $label;
            }
        }

        return false;
    }

    /** Option labels the student may pick, or null for free text. @return list<string>|null */
    private function allowedLabels(Question $question): ?array
    {
        $group = $question->group;
        $labels = fn (mixed $options) => array_values(array_map(fn ($o) => (string) $o['label'], (array) $options));

        return match ($group->question_type->family()) {
            QuestionType::FAMILY_CHOICE_SINGLE => $labels($question->payload['options'] ?? []),
            QuestionType::FAMILY_CHOICE_MULTI, QuestionType::FAMILY_MATCHING => $labels($group->payload['options'] ?? []),
            QuestionType::FAMILY_TRI_STATE => $group->question_type === QuestionType::YES_NO_NOT_GIVEN
                ? ['YES', 'NO', 'NOT_GIVEN'] : ['TRUE', 'FALSE', 'NOT_GIVEN'],
            QuestionType::FAMILY_COMPLETION => isset($group->payload['word_bank']) ? $labels($group->payload['word_bank']) : null,
            QuestionType::FAMILY_DIAGRAM => isset($group->payload['options']) ? $labels($group->payload['options']) : null,
            default => null,
        };
    }
}
