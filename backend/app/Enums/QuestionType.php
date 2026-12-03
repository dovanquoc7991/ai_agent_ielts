<?php

namespace App\Enums;

/**
 * Question types are code, not tables (QUESTION_BANK_DESIGN section 5). Values are stored in a string(40) column.
 * Deviation from the design vocabulary: the Listening completion type FORM_NOTE_TABLE_FLOWCHART_SUMMARY_COMPLETION
 * (44 characters) does not fit string(40), so Listening reuses SUMMARY_COMPLETION and
 * NOTE_TABLE_FLOWCHART_COMPLETION and adds FORM_COMPLETION.
 */
enum QuestionType: string
{
    case MULTIPLE_CHOICE_SINGLE = 'MULTIPLE_CHOICE_SINGLE';
    case MULTIPLE_CHOICE_MULTI = 'MULTIPLE_CHOICE_MULTI';
    case TRUE_FALSE_NOT_GIVEN = 'TRUE_FALSE_NOT_GIVEN';
    case YES_NO_NOT_GIVEN = 'YES_NO_NOT_GIVEN';
    case MATCHING_HEADINGS = 'MATCHING_HEADINGS';
    case MATCHING_INFORMATION = 'MATCHING_INFORMATION';
    case MATCHING_FEATURES = 'MATCHING_FEATURES';
    case MATCHING_SENTENCE_ENDINGS = 'MATCHING_SENTENCE_ENDINGS';
    case MATCHING = 'MATCHING'; // Listening
    case SENTENCE_COMPLETION = 'SENTENCE_COMPLETION';
    case SUMMARY_COMPLETION = 'SUMMARY_COMPLETION';
    case NOTE_TABLE_FLOWCHART_COMPLETION = 'NOTE_TABLE_FLOWCHART_COMPLETION';
    case FORM_COMPLETION = 'FORM_COMPLETION'; // Listening
    case SHORT_ANSWER = 'SHORT_ANSWER';
    case DIAGRAM_LABEL_COMPLETION = 'DIAGRAM_LABEL_COMPLETION'; // Reading
    case PLAN_MAP_DIAGRAM_LABELLING = 'PLAN_MAP_DIAGRAM_LABELLING'; // Listening
    case WRITING_TASK_1_ACADEMIC = 'WRITING_TASK_1_ACADEMIC';
    case WRITING_TASK_1_GENERAL = 'WRITING_TASK_1_GENERAL';
    case WRITING_TASK_2 = 'WRITING_TASK_2';
    case SPEAKING_PART_1 = 'SPEAKING_PART_1';
    case SPEAKING_PART_2 = 'SPEAKING_PART_2';
    case SPEAKING_PART_3 = 'SPEAKING_PART_3';

    public const FAMILY_CHOICE_SINGLE = 'choice_single';

    public const FAMILY_CHOICE_MULTI = 'choice_multi';

    public const FAMILY_TRI_STATE = 'tri_state';

    public const FAMILY_MATCHING = 'matching';

    public const FAMILY_COMPLETION = 'completion';

    public const FAMILY_DIAGRAM = 'diagram';

    public const FAMILY_WRITING = 'writing';

    public const FAMILY_SPEAKING = 'speaking';

    /** One payload validator per family, not per type. */
    public function family(): string
    {
        return match ($this) {
            self::MULTIPLE_CHOICE_SINGLE => self::FAMILY_CHOICE_SINGLE,
            self::MULTIPLE_CHOICE_MULTI => self::FAMILY_CHOICE_MULTI,
            self::TRUE_FALSE_NOT_GIVEN, self::YES_NO_NOT_GIVEN => self::FAMILY_TRI_STATE,
            self::MATCHING_HEADINGS, self::MATCHING_INFORMATION, self::MATCHING_FEATURES,
            self::MATCHING_SENTENCE_ENDINGS, self::MATCHING => self::FAMILY_MATCHING,
            self::SENTENCE_COMPLETION, self::SUMMARY_COMPLETION, self::NOTE_TABLE_FLOWCHART_COMPLETION,
            self::FORM_COMPLETION, self::SHORT_ANSWER => self::FAMILY_COMPLETION,
            self::DIAGRAM_LABEL_COMPLETION, self::PLAN_MAP_DIAGRAM_LABELLING => self::FAMILY_DIAGRAM,
            self::WRITING_TASK_1_ACADEMIC, self::WRITING_TASK_1_GENERAL, self::WRITING_TASK_2 => self::FAMILY_WRITING,
            self::SPEAKING_PART_1, self::SPEAKING_PART_2, self::SPEAKING_PART_3 => self::FAMILY_SPEAKING,
        };
    }

    /** @return list<Skill> */
    public function skills(): array
    {
        return match ($this) {
            self::MULTIPLE_CHOICE_SINGLE, self::MULTIPLE_CHOICE_MULTI, self::SENTENCE_COMPLETION,
            self::SUMMARY_COMPLETION, self::NOTE_TABLE_FLOWCHART_COMPLETION, self::SHORT_ANSWER => [Skill::READING, Skill::LISTENING],
            self::TRUE_FALSE_NOT_GIVEN, self::YES_NO_NOT_GIVEN, self::MATCHING_HEADINGS, self::MATCHING_INFORMATION,
            self::MATCHING_FEATURES, self::MATCHING_SENTENCE_ENDINGS, self::DIAGRAM_LABEL_COMPLETION => [Skill::READING],
            self::MATCHING, self::PLAN_MAP_DIAGRAM_LABELLING, self::FORM_COMPLETION => [Skill::LISTENING],
            self::WRITING_TASK_1_ACADEMIC, self::WRITING_TASK_1_GENERAL, self::WRITING_TASK_2 => [Skill::WRITING],
            self::SPEAKING_PART_1, self::SPEAKING_PART_2, self::SPEAKING_PART_3 => [Skill::SPEAKING],
        };
    }

    /** Objective types get consecutive student-facing numbers; Writing tasks and Speaking prompts do not. */
    public function isNumbered(): bool
    {
        return ! in_array($this->family(), [self::FAMILY_WRITING, self::FAMILY_SPEAKING], true);
    }

    public function scoringMode(): ScoringMode
    {
        return $this === self::MULTIPLE_CHOICE_MULTI ? ScoringMode::UNORDERED_SET : ScoringMode::ORDERED;
    }
}
