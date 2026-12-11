<?php

namespace Database\Factories;

use App\Enums\SpellCategory;
use App\Models\SpellItem;
use App\Models\SpellSession;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<SpellItem> */
class SpellItemFactory extends Factory
{
    protected $model = SpellItem::class;

    public function definition(): array
    {
        return [
            'session_id' => SpellSession::factory(),
            'position' => 1,
            'category' => SpellCategory::NAME,
            'script' => [['t' => 'spell', 'value' => 'THOMPSON']],
            'answer_key' => ['canonical' => 'thompson', 'variants' => [], 'distractors' => []],
        ];
    }
}
