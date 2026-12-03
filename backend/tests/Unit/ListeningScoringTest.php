<?php

namespace Tests\Unit;

use App\Enums\AttemptStatus;
use App\Enums\QuestionType;
use App\Enums\ResultStatus;
use App\Enums\ScoringMode;
use App\Enums\ScoringStatus;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionGroup;
use App\Services\Exams\AttemptContentService;
use App\Services\Exams\ListeningScoringService;
use PHPUnit\Framework\TestCase;

/** Pure scoring rules (no database): normalization, variants, word limits, tri-state, unordered sets. */
class ListeningScoringTest extends TestCase
{
    private function service(): ListeningScoringService
    {
        return new ListeningScoringService(new AttemptContentService);
    }

    /**
     * @param  list<list<string>>  $answers  accepted answers per question; question ids are 1..n
     */
    private function group(QuestionType $type, array $answers, array $payload = [], ScoringMode $mode = ScoringMode::ORDERED): QuestionGroup
    {
        $group = new QuestionGroup(['payload' => $payload]);
        $group->question_type = $type;
        $group->scoring_mode = $mode;
        $questions = [];
        foreach ($answers as $i => $accepted) {
            $q = new Question(['marks' => 1]);
            $q->id = $i + 1;
            $q->setRelation('answers', collect(array_map(fn ($v) => new QuestionAnswer(['value' => $v]), $accepted)));
            $questions[] = $q;
        }
        $group->setRelation('questions', collect($questions));

        return $group;
    }

    public function test_text_answers_are_normalized_but_never_fuzzy_matched(): void
    {
        $g = $this->group(QuestionType::FORM_COMPLETION, [['nine', '9 am'], ['Mondays']], ['max_words' => 2]);

        $this->assertSame([1 => true, 2 => true], $this->service()->scoreGroup($g, [1 => '  NINE. ', 2 => 'mondays']));
        $this->assertSame([1 => true, 2 => false], $this->service()->scoreGroup($g, [1 => '9   AM', 2 => 'monday']));
        $this->assertSame([1 => false, 2 => false], $this->service()->scoreGroup($g, [1 => 'nein', 2 => null]));
        $this->assertSame([1 => false, 2 => false], $this->service()->scoreGroup($g, []));
        $this->assertSame([1 => false, 2 => false], $this->service()->scoreGroup($g, [1 => '   ', 2 => '']));
    }

    public function test_the_word_limit_applies_to_free_text_but_not_to_a_word_bank(): void
    {
        $text = $this->group(QuestionType::SENTENCE_COMPLETION, [['green']], ['max_words' => 1]);
        $this->assertSame([1 => true], $this->service()->scoreGroup($text, [1 => 'Green']));
        $this->assertSame([1 => false], $this->service()->scoreGroup($text, [1 => 'bright green']));

        $bank = $this->group(QuestionType::SUMMARY_COMPLETION, [['B']], ['max_words' => 1, 'word_bank' => [['label' => 'A', 'text' => 'x'], ['label' => 'B', 'text' => 'two words']]]);
        $this->assertSame([1 => true], $this->service()->scoreGroup($bank, [1 => 'b']));
    }

    public function test_option_labels_match_exactly_and_case_insensitively(): void
    {
        $g = $this->group(QuestionType::MATCHING, [['ii'], ['I']], ['options' => []]);
        $this->assertSame([1 => true, 2 => true], $this->service()->scoreGroup($g, [1 => 'II', 2 => 'i']));
        $this->assertSame([1 => false, 2 => false], $this->service()->scoreGroup($g, [1 => 'iii', 2 => 'ii']));
    }

    public function test_tri_state_accepts_spaced_and_hyphenated_not_given(): void
    {
        $g = $this->group(QuestionType::TRUE_FALSE_NOT_GIVEN, [['NOT_GIVEN'], ['TRUE']]);
        $this->assertSame([1 => true, 2 => true], $this->service()->scoreGroup($g, [1 => 'not given', 2 => 'true']));
        $this->assertSame([1 => true, 2 => false], $this->service()->scoreGroup($g, [1 => 'NOT-GIVEN', 2 => 'FALSE']));
    }

    public function test_unordered_set_scores_each_accepted_selection_once(): void
    {
        $g = $this->group(QuestionType::MULTIPLE_CHOICE_MULTI, [['A'], ['C']], [], ScoringMode::UNORDERED_SET);

        $this->assertSame([1 => true, 2 => true], $this->service()->scoreGroup($g, [1 => 'C', 2 => 'A']));
        $this->assertSame([1 => true, 2 => false], $this->service()->scoreGroup($g, [1 => 'A', 2 => 'A']));
        $this->assertSame([1 => false, 2 => true], $this->service()->scoreGroup($g, [1 => 'B', 2 => 'C']));
        $this->assertSame([1 => false, 2 => false], $this->service()->scoreGroup($g, [1 => 'D', 2 => 'E']));
    }

    public function test_a_question_without_a_key_is_never_correct(): void
    {
        $g = $this->group(QuestionType::SHORT_ANSWER, [[]], ['max_words' => 2]);
        $this->assertSame([1 => false], $this->service()->scoreGroup($g, [1 => 'anything']));
    }

    public function test_attempt_status_machine(): void
    {
        $this->assertTrue(AttemptStatus::IN_PROGRESS->canTransitionTo(AttemptStatus::SUBMITTED));
        $this->assertTrue(AttemptStatus::IN_PROGRESS->canTransitionTo(AttemptStatus::EXPIRED));
        $this->assertFalse(AttemptStatus::IN_PROGRESS->canTransitionTo(AttemptStatus::IN_PROGRESS));
        foreach ([AttemptStatus::SUBMITTED, AttemptStatus::EXPIRED, AttemptStatus::ABANDONED, AttemptStatus::VOIDED] as $terminal) {
            $this->assertTrue($terminal->isTerminal());
            $this->assertFalse($terminal->canTransitionTo(AttemptStatus::SUBMITTED));
            $this->assertFalse($terminal->canTransitionTo(AttemptStatus::IN_PROGRESS));
        }
        $this->assertTrue(AttemptStatus::SUBMITTED->hasResult());
        $this->assertTrue(AttemptStatus::EXPIRED->hasResult());
        $this->assertFalse(AttemptStatus::VOIDED->hasResult());
        $this->assertFalse(AttemptStatus::IN_PROGRESS->hasResult());
    }

    public function test_result_and_scoring_status_transitions(): void
    {
        $this->assertTrue(ResultStatus::PENDING->canTransitionTo(ResultStatus::COMPLETE));
        $this->assertFalse(ResultStatus::COMPLETE->canTransitionTo(ResultStatus::PENDING));
        $this->assertTrue(ScoringStatus::VERIFIED->canTransitionTo(ScoringStatus::SUPERSEDED));
        $this->assertFalse(ScoringStatus::SUPERSEDED->canTransitionTo(ScoringStatus::VERIFIED));
    }
}
