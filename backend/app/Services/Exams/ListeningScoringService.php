<?php

namespace App\Services\Exams;

use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\QuestionGroup;
use App\Services\QuestionBank\AnswerNormalizer;
use Illuminate\Support\Collection;

/**
 * Server-side raw scoring of objective questions (SCORING_AND_ANALYTICS section 2). Skill-agnostic despite the name:
 * it scores by question-type family, so Listening and Reading attempts share it. Deterministic and pure apart from
 * writing is_correct / marks_awarded on the attempt's existing answer rows. Keys are read here and nowhere near a response.
 * One mark per question (questions.marks), no partial credit, no negative marking, no fuzzy matching: every accepted
 * variant is authored data.
 */
class ListeningScoringService
{
    public function __construct(private readonly AttemptContentService $content) {}

    /**
     * Grades every question of the attempt's version and writes the result onto the existing attempt_answers rows (no
     * rows are created for unanswered questions). Call inside the attempt lock. `skills` holds the same totals per
     * section skill (a full mock has one entry per skill), in section order.
     *
     * @return array{raw_score: float, raw_max: int, skills: array<string, array{raw_score: float, raw_max: int}>}
     */
    public function grade(ExamAttempt $attempt): array
    {
        $version = $attempt->version()->first();
        $this->content->load($version, true);

        /** @var Collection<int, AttemptAnswer> $rows */
        // Locking read: sees the latest committed answers even when the caller's transaction snapshot is older.
        $rows = $attempt->answers()->lockForUpdate()->get()->keyBy('question_id');
        $given = $rows->map(fn (AttemptAnswer $r) => $r->text())->all();
        $raw = 0.0;
        $max = 0;
        $skills = [];

        foreach ($version->sections as $section) {
            $skills[$section->skill->value] ??= ['raw_score' => 0.0, 'raw_max' => 0];
            $perSkill = &$skills[$section->skill->value];
            foreach ($section->parts as $part) {
                foreach ($part->items as $item) {
                    $group = $item->group;
                    if (! $group->question_type->isNumbered()) {
                        continue;
                    }
                    $verdicts = $this->scoreGroup($group, $given);
                    foreach ($group->questions as $q) {
                        $correct = $verdicts[$q->id] ?? false;
                        $marks = $correct ? (float) $q->marks : 0.0;
                        $raw += $marks;
                        $max += (int) $q->marks;
                        $perSkill['raw_score'] += $marks;
                        $perSkill['raw_max'] += (int) $q->marks;
                        // An unanswered question has no row (QUESTION_BANK_DESIGN section 4): it scores 0 and reads as incorrect.
                        $rows->get($q->id)?->forceFill(['is_correct' => $correct, 'marks_awarded' => $marks])->save();
                    }
                }
            }
            unset($perSkill);
        }

        return ['raw_score' => $raw, 'raw_max' => $max, 'skills' => $skills];
    }

    /**
     * Verdict per question id for one group. `$given` maps question id => submitted string (or null).
     * Groups with scoring_mode UNORDERED_SET (choose N): the questions are interchangeable, each accepted selection
     * earns its mark once, duplicates earn nothing.
     *
     * @param  array<int, string|null>  $given
     * @return array<int, bool>
     */
    public function scoreGroup(QuestionGroup $group, array $given): array
    {
        $family = $group->question_type->family();
        $limit = $this->wordLimit($group);
        $accepted = [];
        foreach ($group->questions as $q) {
            $accepted[$q->id] = $q->answers->map(fn ($a) => $this->canon($family, (string) $a->value))
                ->filter(fn ($v) => $v !== '')->unique()->values()->all();
        }

        $unordered = $group->scoring_mode === ScoringMode::UNORDERED_SET;
        $used = [];
        $verdicts = [];
        foreach ($group->questions as $q) {
            $value = $given[$q->id] ?? null;
            if ($value === null || trim($value) === '' || ($limit !== null && AnswerNormalizer::wordCount($value) > $limit)) {
                $verdicts[$q->id] = false;

                continue;
            }
            $candidate = $this->canon($family, $value);
            if (! $unordered) {
                $verdicts[$q->id] = $candidate !== '' && in_array($candidate, $accepted[$q->id], true);

                continue;
            }
            $verdicts[$q->id] = false;
            foreach ($accepted as $questionId => $list) {
                if (! isset($used[$questionId]) && $candidate !== '' && in_array($candidate, $list, true)) {
                    $used[$questionId] = true;
                    $verdicts[$q->id] = true;
                    break;
                }
            }
        }

        return $verdicts;
    }

    /** Free-text groups carry a word limit; option-based ones (word bank, option labels) do not. */
    private function wordLimit(QuestionGroup $group): ?int
    {
        $family = $group->question_type->family();
        $payload = (array) $group->payload;
        $textual = match ($family) {
            QuestionType::FAMILY_COMPLETION => empty($payload['word_bank']),
            QuestionType::FAMILY_DIAGRAM => empty($payload['options']),
            default => false,
        };

        return $textual && isset($payload['max_words']) ? (int) $payload['max_words'] : null;
    }

    /** Normalized comparison form. Tri-state answers accept "not given" / "NOT-GIVEN" for NOT_GIVEN. */
    private function canon(string $family, string $value): string
    {
        if ($family === QuestionType::FAMILY_TRI_STATE) {
            $value = preg_replace('/[\s-]+/', '_', trim($value)) ?? $value;
        }

        return AnswerNormalizer::normalize($value);
    }
}
