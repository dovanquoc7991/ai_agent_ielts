<?php

namespace Database\Factories;

use App\Models\StudySession;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<StudySession> */
class StudySessionFactory extends Factory
{
    protected $model = StudySession::class;

    public function definition(): array
    {
        $start = now()->addDays(fake()->numberBetween(1, 30))->startOfHour();

        return [
            'user_id' => User::factory(),
            'title' => 'Study '.fake()->unique()->numberBetween(1, 99999),
            'starts_at' => $start,
            'ends_at' => $start->copy()->addHour(),
            'notes' => null,
        ];
    }
}
