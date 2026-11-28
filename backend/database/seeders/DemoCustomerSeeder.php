<?php

namespace Database\Seeders;

use App\Enums\Role;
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
        $user->forceFill(['role' => Role::CUSTOMER, 'status' => UserStatus::ACTIVE, 'email_verified_at' => now()])->save();
    }
}
