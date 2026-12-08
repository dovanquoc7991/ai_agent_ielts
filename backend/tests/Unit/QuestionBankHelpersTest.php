<?php

namespace Tests\Unit;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\QuestionType;
use App\Enums\Skill;
use App\Services\Exams\ExamConfig;
use App\Services\QuestionBank\AnswerNormalizer;
use Tests\TestCase;

class QuestionBankHelpersTest extends TestCase
{
    public function test_answer_normalization_follows_the_scoring_rules(): void
    {
        $this->assertSame('nine o\'clock', AnswerNormalizer::normalize("  Nine   O'Clock.  "));
        $this->assertSame('9 am', AnswerNormalizer::normalize('"9 AM"!'));
        $this->assertSame('$5', AnswerNormalizer::normalize('$5.'));
        $this->assertSame('', AnswerNormalizer::normalize(' .,; '));
        $this->assertSame(2, AnswerNormalizer::wordCount('  the   museum '));
        $this->assertSame(1, AnswerNormalizer::wordCount('well-known'));
    }

    public function test_module_compatibility(): void
    {
        $this->assertTrue(Module::ACADEMIC->accepts(Module::ACADEMIC));
        $this->assertTrue(Module::ACADEMIC->accepts(Module::BOTH));
        $this->assertFalse(Module::ACADEMIC->accepts(Module::GENERAL_TRAINING));
        $this->assertTrue(Module::BOTH->accepts(Module::BOTH));
        $this->assertFalse(Module::BOTH->accepts(Module::ACADEMIC));
    }

    public function test_every_question_type_maps_to_a_family_and_skill_consistently(): void
    {
        foreach (QuestionType::cases() as $type) {
            foreach ($type->skills() as $skill) {
                $writingOrSpeaking = in_array($skill, [Skill::WRITING, Skill::SPEAKING], true);
                $this->assertSame($writingOrSpeaking, ! $type->isNumbered(), $type->value);
            }
        }
        $this->assertSame('UNORDERED_SET', QuestionType::MULTIPLE_CHOICE_MULTI->scoringMode()->value);
        $this->assertSame('ORDERED', QuestionType::SHORT_ANSWER->scoringMode()->value);
    }

    public function test_config_validation_and_resolution(): void
    {
        $this->assertSame([], ExamConfig::validateVersionConfig(null));
        $this->assertSame([], ExamConfig::validateVersionConfig(['SKILL_TEST' => ['timer' => ['seconds' => null, 'scope' => 'part']]]));
        $errors = ExamConfig::validateVersionConfig(['SKILL_TEST' => ['timer' => ['seconds' => 0], 'entitlement' => ['cost' => -1], 'x' => 'y'], 'NOPE' => []]);
        $this->assertSame(['config.SKILL_TEST.timer.seconds', 'config.SKILL_TEST.entitlement.cost', 'config.SKILL_TEST.x', 'config.NOPE'], array_keys($errors));
        $this->assertArrayHasKey('config', ExamConfig::validateVersionConfig([0 => 'list']));

        $resolved = ExamConfig::resolve(ExamMode::PART_TEST, ['PART_TEST' => ['audio' => ['replay' => true]]], ['timer' => ['seconds' => 900]], Skill::READING);
        $this->assertTrue($resolved['audio']['replay']);
        $this->assertFalse($resolved['audio']['pausable']); // untouched default
        $this->assertSame(900, $resolved['timer']['seconds']);
        $this->assertSame(1, $resolved['entitlement']['cost']);
        $skill = ExamConfig::resolve(ExamMode::SKILL_TEST, null, null, Skill::LISTENING);
        $this->assertSame(1, $skill['entitlement']['cost']);
        $this->assertSame(['scope' => 'section', 'seconds' => 1800, 'enforced' => true], $skill['timer']); // exam.section_seconds.LISTENING
        $this->assertSame(['mode' => 'after_submit', 'explanations' => true], $skill['feedback']);
        $this->assertSame(['replay' => false, 'pausable' => false], $skill['audio']);
        $this->assertSame('free', $skill['navigation']['order']);
    }
}
