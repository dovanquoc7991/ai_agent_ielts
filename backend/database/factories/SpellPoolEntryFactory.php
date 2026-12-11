<?php

namespace Database\Factories;

use App\Enums\SpellCategory;
use App\Models\SpellPoolEntry;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellPoolEntry> */
class SpellPoolEntryFactory extends Factory
{
    protected $model = SpellPoolEntry::class;

    public function definition(): array
    {
        return [
            'category' => SpellCategory::NAME,
            'value' => fake()->unique()->lastName().fake()->unique()->numerify('###'),
            'locale_tags' => ['en-GB'],
            'difficulty' => 1,
            'source' => 'factory',
            'licence' => 'CC0',
        ];
    }
}
