<?php

namespace Database\Factories;

use App\Enums\SpellCategory;
use App\Enums\SpellConfusionKind;
use App\Models\SpellConfusion;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellConfusion> */
class SpellConfusionFactory extends Factory
{
    protected $model = SpellConfusion::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'kind' => SpellConfusionKind::LETTER,
            'expected' => 'B',
            'actual' => 'D',
            'category' => SpellCategory::NAME,
            'occurred_at' => now()->startOfSecond(),
        ];
    }
}
