<?php

namespace Database\Factories;

use App\Models\VocabGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabGroup> */
class VocabGroupFactory extends Factory
{
    protected $model = VocabGroup::class;

    public function definition(): array
    {
        $n = fake()->unique()->numberBetween(1, 999999);

        return ['slug' => 'type-'.$n, 'name_en' => 'Type '.$n, 'name_vi' => 'Loai '.$n, 'art' => 'generic', 'visible' => true, 'position' => 0];
    }
}
