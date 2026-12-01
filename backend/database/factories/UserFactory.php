<?php

namespace Database\Factories;

use App\Enums\CurrentLevel;
use App\Enums\Gender;
use App\Enums\Role;
use App\Enums\StudyPurpose;
use App\Enums\UserStatus;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * @extends Factory<User>
 */
class UserFactory extends Factory
{
    protected static ?string $password;

    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password' => static::$password ??= Hash::make('password'),
            'remember_token' => Str::random(10),
            'role' => Role::CUSTOMER,
            'status' => UserStatus::ACTIVE,
            'date_of_birth' => fake()->dateTimeBetween('-40 years', '-16 years')->format('Y-m-d'),
            'gender' => fake()->randomElement(Gender::cases()),
            'avatar_emoji' => fake()->randomElement(config('onboarding.avatars')),
            'target_band' => fake()->randomElement(['6.0', '6.5', '7.0', '7.5']),
            'exam_date' => fake()->dateTimeBetween('+1 month', '+6 months')->format('Y-m-d'),
            'study_purpose' => fake()->randomElement(StudyPurpose::cases()),
            'current_level' => fake()->randomElement(CurrentLevel::cases()),
            'onboarding_completed_at' => now(),
        ];
    }

    /** A fresh account that has not completed onboarding: every onboarding field is null. */
    public function notOnboarded(): static
    {
        return $this->state(fn () => [
            'date_of_birth' => null,
            'gender' => null,
            'avatar_emoji' => null,
            'target_band' => null,
            'exam_date' => null,
            'study_purpose' => null,
            'current_level' => null,
            'onboarding_completed_at' => null,
        ]);
    }

    public function unverified(): static
    {
        return $this->state(fn () => ['email_verified_at' => null]);
    }

    public function admin(): static
    {
        return $this->state(fn () => ['role' => Role::ADMIN]);
    }

    public function suspended(): static
    {
        return $this->state(fn () => ['status' => UserStatus::SUSPENDED]);
    }
}
