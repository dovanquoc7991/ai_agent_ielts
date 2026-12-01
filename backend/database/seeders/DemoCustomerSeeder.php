<?php

namespace Database\Seeders;

use App\Enums\CurrentLevel;
use App\Enums\Role;
use App\Enums\StudyPurpose;
use App\Enums\UserStatus;
use App\Models\User;
use Illuminate\Database\Seeder;

/** Local-only demo CUSTOMER. Credentials come from DEMO_CUSTOMER_EMAIL / DEMO_CUSTOMER_PASSWORD; silently skipped when unset. */
class DemoCustomerSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            return;
        }

        $email = config('platform.seed_demo_customer_email');
        $password = config('platform.seed_demo_customer_password');
        if (! $email || ! $password) {
            return;
        }

        $email = strtolower($email);
        if (User::withTrashed()->where('email', $email)->exists()) {
            return; // idempotent: never overwrite an existing account
        }

        $user = new User(['name' => 'Demo Customer', 'email' => $email, 'password' => $password]);
        // Onboarded demo profile (ADR-014) so the demo account is not held at the onboarding survey.
        $user->forceFill([
            'role' => Role::CUSTOMER,
            'status' => UserStatus::ACTIVE,
            'email_verified_at' => now(),
            'date_of_birth' => '2000-01-01',
            'avatar_emoji' => 'fox',
            'target_band' => 7.0,
            'study_purpose' => StudyPurpose::STUDY_ABROAD,
            'current_level' => CurrentLevel::BAND_5_6,
            'onboarding_completed_at' => now(),
        ])->save();
    }
}
