<?php

namespace Database\Factories;

use App\Models\ExamBundle;
use App\Models\ExamBundleItem;
use App\Models\ExamSet;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamBundleItem> */
class ExamBundleItemFactory extends Factory
{
    protected $model = ExamBundleItem::class;

    public function definition(): array
    {
        return [
            'exam_bundle_id' => ExamBundle::factory(),
            'exam_set_id' => ExamSet::factory(),
            'position' => 0,
            'added_at' => now(),
        ];
    }

    public function removed(): static
    {
        return $this->state(fn () => ['removed_at' => now()]);
    }
}
