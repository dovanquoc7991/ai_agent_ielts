<?php

namespace Database\Factories;

use App\Enums\SpellCategory;
use App\Enums\SpellMode;
use App\Enums\SpellSessionStatus;
use App\Models\SpellSession;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellSession> */
class SpellSessionFactory extends Factory
{
    protected $model = SpellSession::class;

    public function definition(): array
    {
        $at = now()->startOfSecond();

        return [
            'user_id' => User::factory(),
            'mode' => SpellMode::TRAINING,
            'category' => SpellCategory::NAME,
            'level' => 1,
            'accent' => 'en-GB',
            'seed' => fake()->numberBetween(1, 2147483647),
            'generator_version' => 1,
            'item_count' => 10,
            'status' => SpellSessionStatus::ACTIVE,
            'started_at' => $at,
            'expires_at' => $at->copy()->addHours(2),
        ];
    }

    public function submitted(): static
    {
        return $this->state(fn () => [
            'status' => SpellSessionStatus::SUBMITTED, 'correct_count' => 8, 'score_pct' => 80,
            'submitted_at' => now()->startOfSecond(),
        ]);
    }
}
