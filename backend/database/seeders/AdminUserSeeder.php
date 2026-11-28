<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Models\User;
use Illuminate\Database\Seeder;

/** Local/testing only. Credentials come from ADMIN_EMAIL / ADMIN_PASSWORD; skipped when unset. */
class AdminUserSeeder extends Seeder
{
    public function run(): void
    {
        $email = config('platform.seed_admin_email');
        $password = config('platform.seed_admin_password');

        if (! $email || ! $password) {
            $this->command?->warn('ADMIN_EMAIL/ADMIN_PASSWORD not set: admin user not seeded.');

            return;
        }

        $user = User::withTrashed()->where('email', strtolower($email))->first();

        if ($user) {
            return; // idempotent: never overwrite an existing account
        }

        $user = new User(['name' => 'Administrator', 'email' => strtolower($email), 'password' => $password]);
        $user->forceFill([
            'role' => Role::ADMIN,
            'status' => UserStatus::ACTIVE,
            'email_verified_at' => now(),
        ])->save();
    }
}
