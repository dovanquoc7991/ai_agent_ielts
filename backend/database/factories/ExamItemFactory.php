<?php

namespace Database\Factories;

use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\QuestionGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamItem> */
class ExamItemFactory extends Factory
{
    protected $model = ExamItem::class;

    public function definition(): array
    {
        return ['exam_part_id' => ExamPart::factory(), 'position' => 1, 'question_group_id' => QuestionGroup::factory()];
    }
}
