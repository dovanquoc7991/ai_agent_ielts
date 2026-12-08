<?php

namespace Database\Factories;

use App\Models\DailyActivity;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<DailyActivity> */
class DailyActivityFactory extends Factory
{
    protected $model = DailyActivity::class;

    public function definition(): array
    {
        return ['user_id' => User::factory(), 'day_key' => now()->toDateString()];
    }
}
