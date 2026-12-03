<?php

namespace Database\Factories;

use App\Models\Question;
use App\Models\QuestionExplanation;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<QuestionExplanation> */
class QuestionExplanationFactory extends Factory
{
    protected $model = QuestionExplanation::class;

    public function definition(): array
    {
        return [
            'question_id' => Question::factory(),
            'body' => ['en' => 'See the second paragraph.', 'vi' => 'Xem doan thu hai.'],
        ];
    }
}
