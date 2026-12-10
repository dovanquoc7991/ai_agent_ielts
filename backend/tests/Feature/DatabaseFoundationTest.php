<?php

namespace Tests\Feature;

use App\Models\SubscriptionPlan;
use App\Models\User;
use App\Models\WebsiteSetting;
use Database\Seeders\AdminUserSeeder;
use Database\Seeders\WebsiteSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DatabaseFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_migrations_ran_and_core_tables_exist(): void
    {
        Artisan::call('migrate:status', ['--pending' => true]);
        $this->assertStringNotContainsString('Pending', Artisan::output());

        foreach (['users', 'subscription_plans', 'subscriptions', 'exam_attempts', 'contact_messages',
            'website_settings', 'audit_logs', 'faqs'] as $table) {
            $this->assertTrue(Schema::hasTable($table), "missing table $table");
        }
        foreach (['packages', 'carts', 'orders', 'payments', 'user_entitlements', 'coupon_codes'] as $table) {
            $this->assertFalse(Schema::hasTable($table), "legacy table $table should be removed");
        }
        $this->assertTrue(Schema::hasColumns('users', ['role', 'status', 'deleted_at']));
    }

    public function test_seeder_is_idempotent_and_creates_subscription_plans(): void
    {
        config(['platform.seed_admin_email' => 'Admin@Example.test', 'platform.seed_admin_password' => 'a-long-test-pass']);

        $this->seed();
        $counts = [SubscriptionPlan::count(), WebsiteSetting::count(), User::count()];
        $this->seed();
        $this->assertSame($counts, [SubscriptionPlan::count(), WebsiteSetting::count(), User::count()]);

        $this->assertSame(['basic', 'plus-monthly', 'plus-yearly', 'premium-monthly', 'premium-yearly'],
            SubscriptionPlan::orderBy('display_order')->pluck('code')->all());

        $admin = User::where('email', 'admin@example.test')->first();
        $this->assertTrue($admin->isAdmin());
        $this->assertNotSame('a-long-test-pass', $admin->password);
    }

    public function test_settings_seeder_does_not_overwrite_admin_edits(): void
    {
        $this->seed(WebsiteSettingsSeeder::class);
        WebsiteSetting::where('key', 'site_name')->update(['value' => json_encode('Custom')]);
        $this->seed(WebsiteSettingsSeeder::class);

        $this->assertSame('Custom', WebsiteSetting::where('key', 'site_name')->first()->value);
        $this->assertDatabaseMissing('website_settings', ['key' => 'payment_manual_instructions']);
    }

    public function test_admin_seeder_skips_without_env_credentials(): void
    {
        config(['platform.seed_admin_email' => null, 'platform.seed_admin_password' => null]);
        $this->seed(AdminUserSeeder::class);

        $this->assertSame(0, User::count());
    }

    public function test_role_and_status_are_not_mass_assignable(): void
    {
        $u = User::create(['name' => 'X', 'email' => 'x@example.test', 'password' => 'secret-pass-1', 'role' => 'ADMIN', 'status' => 'SUSPENDED']);

        $this->assertFalse($u->fresh()->isAdmin());
        $this->assertSame('ACTIVE', $u->fresh()->status->value);
    }
}
