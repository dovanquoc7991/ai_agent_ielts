<?php

namespace Database\Factories;

use App\Models\Question;
use App\Models\QuestionGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Question> */
class QuestionFactory extends Factory
{
    protected $model = Question::class;

    public function definition(): array
    {
        return [
            'question_group_id' => QuestionGroup::factory(),
            'position' => 1,
            'marks' => 1,
            'payload' => ['schema_version' => 1, 'prompt' => 'The library opens at ____ every day.'],
        ];
    }
}
