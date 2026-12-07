<?php

namespace Database\Factories;

use App\Enums\CourseStatus;
use App\Models\Course;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Course> */
class CourseFactory extends Factory
{
    protected $model = Course::class;

    public function definition(): array
    {
        return [
            'title' => 'Course '.fake()->unique()->numberBetween(1, 99999),
            'description' => null,
            'status' => CourseStatus::PUBLISHED,
        ];
    }

    public function draft(): static
    {
        return $this->state(['status' => CourseStatus::DRAFT]);
    }
}
