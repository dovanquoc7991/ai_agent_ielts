<?php

namespace Database\Factories;

use App\Models\AppSetting;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<AppSetting> */
class AppSettingFactory extends Factory
{
    protected $model = AppSetting::class;

    public function definition(): array
    {
        return ['key' => 'ai.'.fake()->unique()->lexify('????????'), 'value' => '1', 'is_secret' => false];
    }
}
