<?php

namespace Tests\Feature;

use App\Models\Package;
use App\Models\User;
use App\Models\WebsiteSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DatabaseFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_migrations_run_on_a_clean_sqlite_file(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'ielts_mig_');
        config(['database.connections.clean_file' => [
            'driver' => 'sqlite', 'database' => $path, 'prefix' => '', 'foreign_key_constraints' => true,
        ]]);

        try {
            $code = Artisan::call('migrate', ['--database' => 'clean_file', '--force' => true]);
            $this->assertSame(0, $code);

            $schema = Schema::connection('clean_file');
            foreach (['users', 'packages', 'package_features', 'package_entitlement_rules', 'carts', 'cart_items',
                'orders', 'order_items', 'payments', 'payment_events', 'user_entitlements', 'entitlement_features',
                'entitlement_usages', 'coupon_codes', 'coupon_redemptions', 'contact_messages', 'website_settings',
                'audit_logs'] as $table) {
                $this->assertTrue($schema->hasTable($table), "missing table $table");
            }
            $this->assertTrue($schema->hasColumns('users', ['role', 'status', 'deleted_at']));
        } finally {
            DB::purge('clean_file');
            @unlink($path);
        }
    }

    public function test_seeder_is_idempotent_and_creates_all_package_types(): void
    {
        config(['platform.seed_admin_email' => 'Admin@Example.test', 'platform.seed_admin_password' => 'a-long-test-pass']);

        $this->seed();
        $counts = [Package::withTrashed()->count(), WebsiteSetting::count(), User::count()];
        $this->seed();
        $this->assertSame($counts, [Package::withTrashed()->count(), WebsiteSetting::count(), User::count()]);

        $this->assertSame(['HYBRID', 'MONTHLY', 'TEST_QUANTITY', 'YEARLY'],
            Package::distinct()->orderBy('type')->pluck('type')->map->value->all());
        $this->assertTrue(Package::where('unlimited_tests', true)->where('validity_unit', 'YEAR')->where('type', 'HYBRID')->exists());
        $this->assertGreaterThan(0, Package::first()->features()->count());

        $admin = User::where('email', 'admin@example.test')->first();
        $this->assertTrue($admin->isAdmin());
        $this->assertNotSame('a-long-test-pass', $admin->password);
    }

    public function test_settings_seeder_does_not_overwrite_admin_edits(): void
    {
        $this->seed(\Database\Seeders\WebsiteSettingsSeeder::class);
        WebsiteSetting::where('key', 'site_name')->update(['value' => json_encode('Custom')]);
        $this->seed(\Database\Seeders\WebsiteSettingsSeeder::class);

        $this->assertSame('Custom', WebsiteSetting::where('key', 'site_name')->first()->value);
        $this->assertFalse(WebsiteSetting::where('key', 'bank_transfer_instructions')->first()->is_public);
    }

    public function test_admin_seeder_skips_without_env_credentials(): void
    {
        config(['platform.seed_admin_email' => null, 'platform.seed_admin_password' => null]);
        $this->seed(\Database\Seeders\AdminUserSeeder::class);

        $this->assertSame(0, User::count());
    }

    public function test_role_and_status_are_not_mass_assignable(): void
    {
        $u = User::create(['name' => 'X', 'email' => 'x@example.test', 'password' => 'secret-pass-1', 'role' => 'ADMIN', 'status' => 'SUSPENDED']);

        $this->assertFalse($u->fresh()->isAdmin());
        $this->assertSame('ACTIVE', $u->fresh()->status->value);
    }
}
