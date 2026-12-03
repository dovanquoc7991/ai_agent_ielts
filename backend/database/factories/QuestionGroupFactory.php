<?php

namespace Database\Factories;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Enums\Skill;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionGroup;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<QuestionGroup> */
class QuestionGroupFactory extends Factory
{
    protected $model = QuestionGroup::class;

    public function definition(): array
    {
        $author = User::factory()->admin();

        return [
            'revision' => 1,
            'skill' => Skill::READING,
            'module' => Module::BOTH,
            'question_type' => QuestionType::SENTENCE_COMPLETION,
            'title' => 'Complete the sentences',
            'instruction' => 'Write NO MORE THAN TWO WORDS for each answer.',
            'payload' => ['schema_version' => 1, 'max_words' => 2],
            'scoring_mode' => ScoringMode::ORDERED,
            'status' => ContentStatus::READY,
            'source' => 'Authored by the content team',
            'original_content_confirmed_at' => now(),
            'original_content_confirmed_by' => $author,
            'created_by' => $author,
        ];
    }

    /** Adds $count sentence-completion questions, each with one accepted answer ("answer 1", ...). */
    public function withQuestions(int $count = 3): static
    {
        return $this->afterCreating(function (QuestionGroup $group) use ($count) {
            for ($i = 1; $i <= $count; $i++) {
                $q = Question::factory()->create(['question_group_id' => $group->id, 'position' => $i]);
                QuestionAnswer::factory()->create(['question_id' => $q->id, 'value' => "answer $i", 'normalized' => "answer $i", 'is_primary' => true]);
            }
        });
    }

    public function draft(): static
    {
        return $this->state(fn () => ['status' => ContentStatus::DRAFT]);
    }

    public function frozen(): static
    {
        return $this->state(fn () => ['frozen_at' => now()]);
    }

    public function unconfirmed(): static
    {
        return $this->state(fn () => ['original_content_confirmed_at' => null, 'original_content_confirmed_by' => null]);
    }
}
