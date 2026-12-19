<?php

namespace Database\Factories;

use App\Enums\PackStatus;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabPack> */
class VocabPackFactory extends Factory
{
    protected $model = VocabPack::class;

    public function definition(): array
    {
        $n = fake()->unique()->numberBetween(1, 999999);

        return [
            'group_id' => VocabGroup::factory(),
            'slug' => 'pack-'.$n,
            'name_en' => 'Pack '.$n,
            'name_vi' => 'Goi '.$n,
            'difficulty' => 1,
            'status' => PackStatus::DRAFT,
            'position' => 0,
        ];
    }

    public function published(): static
    {
        return $this->state(fn () => ['status' => PackStatus::PUBLISHED]);
    }
}
