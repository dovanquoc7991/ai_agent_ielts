<?php

namespace Database\Factories;

use App\Models\Course;
use App\Models\CourseSession;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<CourseSession> */
class CourseSessionFactory extends Factory
{
    protected $model = CourseSession::class;

    public function definition(): array
    {
        $start = now()->addDays(fake()->numberBetween(1, 30))->startOfHour();

        return [
            'course_id' => Course::factory(),
            'title' => 'Session '.fake()->unique()->numberBetween(1, 99999),
            'starts_at' => $start,
            'ends_at' => $start->copy()->addHour(),
        ];
    }
}
