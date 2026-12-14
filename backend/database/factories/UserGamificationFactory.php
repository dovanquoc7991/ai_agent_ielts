<?php

namespace Database\Factories;

use App\Models\User;
use App\Models\UserGamification;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<UserGamification> */
class UserGamificationFactory extends Factory
{
    protected $model = UserGamification::class;

    public function definition(): array
    {
        return ['user_id' => User::factory(), 'leaderboard_key' => UserGamification::newLeaderboardKey()];
    }
}
