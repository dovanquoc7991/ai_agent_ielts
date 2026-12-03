<?php

namespace Database\Factories;

use App\Enums\Skill;
use App\Models\ExamSection;
use App\Models\ExamVersion;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamSection> */
class ExamSectionFactory extends Factory
{
    protected $model = ExamSection::class;

    public function definition(): array
    {
        return ['exam_version_id' => ExamVersion::factory(), 'skill' => Skill::READING, 'position' => 1, 'title' => 'Reading'];
    }
}
