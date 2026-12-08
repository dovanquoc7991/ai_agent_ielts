<?php

namespace Database\Factories;

use App\Models\GameRound;
use App\Models\GameSession;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<GameRound> */
class GameRoundFactory extends Factory
{
    protected $model = GameRound::class;

    public function definition(): array
    {
        return [
            'session_id' => GameSession::factory(),
            'position' => 1,
            'payload' => ['prompt' => 'term', 'options' => ['a', 'b', 'c', 'd'], 'answer' => 'a'],
        ];
    }
}
