<?php

namespace Database\Factories;

use App\Models\VocabTopic;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabTopic> */
class VocabTopicFactory extends Factory
{
    protected $model = VocabTopic::class;

    public function definition(): array
    {
        $n = fake()->unique()->numberBetween(1, 999999);

        return ['slug' => 'topic-'.$n, 'name_en' => 'Topic '.$n, 'name_vi' => 'Chu de '.$n, 'position' => 0];
    }
}
