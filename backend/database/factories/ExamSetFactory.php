<?php

namespace Database\Factories;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\Skill;
use App\Models\ExamSet;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<ExamSet> */
class ExamSetFactory extends Factory
{
    protected $model = ExamSet::class;

    public function definition(): array
    {
        $title = 'Reading test '.fake()->unique()->numberBetween(1, 99999);

        return [
            'slug' => Str::slug($title),
            'title' => $title,
            'kind' => ExamMode::PART_TEST,
            'skill' => Skill::READING,
            'module' => Module::ACADEMIC,
            'status' => PublicationStatus::DRAFT,
            'created_by' => User::factory()->admin(),
        ];
    }
}
