<?php

namespace Database\Factories;

use App\Enums\SpellConfusionKind;
use App\Models\SpellConfusionStat;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellConfusionStat> */
class SpellConfusionStatFactory extends Factory
{
    protected $model = SpellConfusionStat::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'kind' => SpellConfusionKind::LETTER,
            'expected' => 'B',
            'actual' => 'D',
            'count' => 1,
            'last_at' => now()->startOfSecond(),
        ];
    }
}
