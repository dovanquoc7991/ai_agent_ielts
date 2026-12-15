<?php

namespace Database\Factories;

use App\Models\AiConsent;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<AiConsent> */
class AiConsentFactory extends Factory
{
    protected $model = AiConsent::class;

    public function definition(): array
    {
        return ['user_id' => User::factory(), 'version' => '1', 'consented_at' => now()];
    }
}
