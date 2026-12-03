<?php

namespace Database\Factories;

use App\Models\Question;
use App\Models\QuestionAnswer;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<QuestionAnswer> */
class QuestionAnswerFactory extends Factory
{
    protected $model = QuestionAnswer::class;

    public function definition(): array
    {
        return [
            'question_id' => Question::factory(),
            'value' => 'nine',
            'normalized' => 'nine',
            'position' => 1,
            'is_primary' => true,
        ];
    }
}
