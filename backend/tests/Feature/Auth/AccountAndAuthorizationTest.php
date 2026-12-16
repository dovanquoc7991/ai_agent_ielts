<?php

namespace Tests\Feature\Auth;

use App\Models\AuditLog;
use App\Models\User;
use Database\Seeders\AdminUserSeeder;
use Database\Seeders\DemoCustomerSeeder;
use Illuminate\Support\Carbon;

class AccountAndAuthorizationTest extends AuthTestCase
{
    public function test_admin_ping_matrix(): void
    {
        $this->assertEnvelope($this->getJson('/api/v1/admin/ping'), 401, 'unauthenticated');

        $customer = $this->customer();
        $this->assertEnvelope($this->actingAs($customer)->getJson('/api/v1/admin/ping'), 403, 'forbidden');
        $this->assertDatabaseHas('audit_logs', ['action' => 'authz.denied', 'actor_id' => $customer->id]);

        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->getJson('/api/v1/admin/ping')->assertOk()->assertExactJson(['data' => ['status' => 'ok']]);
    }

    public function test_role_escalation_attempts_are_blocked(): void
    {
        $user = $this->customer();
        $this->actingAs($user)->patchJson('/api/v1/me', ['role' => 'ADMIN'])->assertOk();
        $this->actingAs($user)->putJson('/api/v1/me/password', [
            'role' => 'ADMIN',
            'current_password' => self::PASSWORD,
            'password' => 'NewStr0ngPass!',
            'password_confirmation' => 'NewStr0ngPass!',
        ])->assertOk();

        $this->assertSame('CUSTOMER', $user->fresh()->role->value);
        $this->assertEnvelope($this->actingAs($user->fresh())->getJson('/api/v1/admin/ping'), 403, 'forbidden');
    }

    public function test_audit_denial_log_has_no_secrets(): void
    {
        $this->actingAs($this->customer())->getJson('/api/v1/admin/ping');
        $log = AuditLog::where('action', 'authz.denied')->firstOrFail();
        $this->assertSame('/api/v1/admin/ping', $log->after['path']);
    }

    public function test_only_the_plan_and_vocabulary_overview_remain_in_the_account_area(): void
    {
        foreach (['packages', 'orders', 'payments'] as $path) {
            $this->getJson("/api/v1/account/$path")->assertNotFound();
        }

        $this->travelTo(Carbon::parse('2026-12-15 10:00:00', 'UTC'));
        $this->actingAs($this->customer())->getJson('/api/v1/account/overview')->assertOk()->assertExactJson(['data' => [
            'vocabulary' => ['due_today' => 0, 'new' => 0, 'learning' => 0, 'reviewing' => 0, 'mastered' => 0, 'total' => 0],
            'plan' => [
                'tier' => 'FREE',
                'resets_at' => '2026-12-31T17:00:00+00:00',
                'timezone' => 'Asia/Ho_Chi_Minh',
                'hearts' => [
                    'daily_limit' => 5, 'used_today' => 0, 'remaining' => 5,
                    'resets_at' => '2026-12-16T00:00:00+07:00', 'timezone' => 'Asia/Ho_Chi_Minh',
                    'next_heart_at' => null, 'regen_minutes' => 60,
                    'restore' => ['eligible' => false, 'restored_today' => 0, 'restore_cap' => 3, 'items' => 8, 'need_correct' => 7],
                ],
                'quotas' => [
                    'SKILL_TEST' => ['limit' => 3, 'used' => 0, 'open' => 0, 'remaining' => 3],
                    'PART_TEST' => ['limit' => 5, 'used' => 0, 'open' => 0, 'remaining' => 5],
                    'FULL_MOCK' => ['limit' => 1, 'used' => 0, 'open' => 0, 'remaining' => 1],
                ],
            ],
        ]]);
    }

    public function test_demo_customer_seeder_skips_when_unset_and_seeds_from_env_config(): void
    {
        config(['platform.seed_demo_customer_email' => null, 'platform.seed_demo_customer_password' => null]);
        $this->seed(DemoCustomerSeeder::class);
        $this->assertDatabaseCount('users', 0);

        config(['platform.seed_demo_customer_email' => 'Demo@Example.test', 'platform.seed_demo_customer_password' => 'DemoPassw0rd!x']);
        $this->seed(DemoCustomerSeeder::class);
        $this->seed(DemoCustomerSeeder::class);
        $this->assertDatabaseCount('users', 1);
        $u = User::first();
        $this->assertSame('demo@example.test', $u->email);
        $this->assertSame('CUSTOMER', $u->role->value);
        $this->assertNotSame('DemoPassw0rd!x', $u->password);
    }

    public function test_admin_seeder_skips_when_unset(): void
    {
        config(['platform.seed_admin_email' => null, 'platform.seed_admin_password' => null]);
        $this->seed(AdminUserSeeder::class);
        $this->assertDatabaseCount('users', 0);
    }
}
