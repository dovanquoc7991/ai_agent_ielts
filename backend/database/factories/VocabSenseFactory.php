<?php

namespace Database\Factories;

use App\Models\VocabSense;
use App\Models\VocabWord;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabSense> */
class VocabSenseFactory extends Factory
{
    protected $model = VocabSense::class;

    public function definition(): array
    {
        return [
            'word_id' => VocabWord::factory(),
            'position' => 1,
            'definition_en' => 'An original sample definition written for tests.',
            'meaning_vi' => 'Nghia mau viet cho kiem thu.',
            'example_en' => 'An original example sentence.',
        ];
    }
}
