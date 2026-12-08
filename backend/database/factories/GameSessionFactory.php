<?php

namespace Database\Factories;

use App\Enums\GameDifficulty;
use App\Enums\GameSessionStatus;
use App\Enums\GameSourceKind;
use App\Enums\GameType;
use App\Models\GameSession;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<GameSession> */
class GameSessionFactory extends Factory
{
    protected $model = GameSession::class;

    public function definition(): array
    {
        $at = now()->startOfSecond();

        return [
            'user_id' => User::factory(),
            'game' => GameType::MULTIPLE_CHOICE,
            'difficulty' => GameDifficulty::EASY,
            'source_kind' => GameSourceKind::MY_WORDS,
            'source_ref' => null,
            'seed' => fake()->numberBetween(1, 2147483647),
            'status' => GameSessionStatus::ACTIVE,
            'round_count' => 10,
            'xp_awarded' => 0,
            'started_at' => $at,
            'expires_at' => $at->copy()->addHours(2),
        ];
    }

    public function finished(): static
    {
        return $this->state(fn () => [
            'status' => GameSessionStatus::FINISHED, 'correct_count' => 8, 'score' => 80, 'duration_ms' => 120000,
            'finished_at' => now()->startOfSecond(),
        ]);
    }
}
