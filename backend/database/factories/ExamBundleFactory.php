<?php

namespace Database\Factories;

use App\Enums\BundleStatus;
use App\Models\ExamBundle;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamBundle> */
class ExamBundleFactory extends Factory
{
    protected $model = ExamBundle::class;

    public function definition(): array
    {
        $n = fake()->unique()->numberBetween(1, 999999);

        return [
            'slug' => 'bundle-'.$n,
            'title_en' => 'Bundle '.$n,
            'title_vi' => 'Goi de '.$n,
            'price_amount' => 499,
            'currency' => 'USD',
            'validity_days' => 30,
            'status' => BundleStatus::DRAFT,
            'position' => 0,
        ];
    }

    public function published(): static
    {
        return $this->state(fn () => ['status' => BundleStatus::PUBLISHED]);
    }

    public function trial(): static
    {
        return $this->state(fn () => ['price_amount' => 0]);
    }
}
