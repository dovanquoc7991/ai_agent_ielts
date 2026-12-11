<?php

namespace Database\Factories;

use App\Enums\SpellCategory;
use App\Models\SpellLevel;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellLevel> */
class SpellLevelFactory extends Factory
{
    protected $model = SpellLevel::class;

    public function definition(): array
    {
        return ['user_id' => User::factory(), 'category' => SpellCategory::NAME, 'level' => 1, 'recent_pct' => 0];
    }
}
