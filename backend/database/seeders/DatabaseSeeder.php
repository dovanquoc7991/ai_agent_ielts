<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Production-safe, idempotent.
        $this->call([WebsiteSettingsSeeder::class, FaqSeeder::class, BandConversionSeeder::class]);

        // Local sample data only.
        if (app()->environment(['local', 'testing'])) {
            $this->call([
                AdminUserSeeder::class,
                DemoCustomerSeeder::class,
                PackageSeeder::class,
                CouponSeeder::class,
            ]);
        }
    }
}
