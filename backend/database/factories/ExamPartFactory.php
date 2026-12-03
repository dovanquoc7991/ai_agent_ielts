<?php

namespace Database\Factories;

use App\Models\ExamPart;
use App\Models\ExamSection;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamPart> */
class ExamPartFactory extends Factory
{
    protected $model = ExamPart::class;

    public function definition(): array
    {
        return ['exam_section_id' => ExamSection::factory(), 'position' => 1, 'label' => 'Passage 1'];
    }
}
