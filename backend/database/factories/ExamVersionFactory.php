<?php

namespace Database\Factories;

use App\Enums\PublicationStatus;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamVersion> */
class ExamVersionFactory extends Factory
{
    protected $model = ExamVersion::class;

    public function definition(): array
    {
        return [
            'exam_set_id' => ExamSet::factory(),
            'version' => 1,
            'status' => PublicationStatus::DRAFT,
            'allowed_modes' => ['SKILL_TEST', 'PART_TEST'],
        ];
    }
}
