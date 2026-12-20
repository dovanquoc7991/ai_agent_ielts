<?php

namespace Database\Factories;

use App\Enums\GrantSource;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ExamBundleGrant> */
class ExamBundleGrantFactory extends Factory
{
    protected $model = ExamBundleGrant::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'exam_bundle_id' => ExamBundle::factory(),
            'source' => GrantSource::ADMIN,
            'starts_at' => now()->subMinute(),
            'expires_at' => now()->addDays(30),
        ];
    }

    public function expired(): static
    {
        return $this->state(fn () => ['starts_at' => now()->subDays(40), 'expires_at' => now()->subDay()]);
    }

    public function revoked(): static
    {
        return $this->state(fn () => ['revoked_at' => now()]);
    }
}
