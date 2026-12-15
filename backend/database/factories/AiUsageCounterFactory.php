<?php

namespace Database\Factories;

use App\Models\AiUsageCounter;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<AiUsageCounter> */
class AiUsageCounterFactory extends Factory
{
    protected $model = AiUsageCounter::class;

    public function definition(): array
    {
        return ['user_id' => User::factory(), 'period' => now()->utc()->format('Y-m'), 'request_count' => 1];
    }
}
