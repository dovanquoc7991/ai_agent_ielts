<?php

namespace Database\Factories;

use App\Models\ExaminerFeedback;
use App\Models\ScoringRecord;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExaminerFeedback> */
class ExaminerFeedbackFactory extends Factory
{
    protected $model = ExaminerFeedback::class;

    public function definition(): array
    {
        return [
            'scoring_record_id' => ScoringRecord::factory(),
            'examiner_id' => User::factory(),
            'comment' => fake()->sentence(),
        ];
    }
}
