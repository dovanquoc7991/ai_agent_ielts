<?php

namespace Tests\Feature\Auth;

use App\Models\AuditLog;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;
use Database\Seeders\AdminUserSeeder;
use Database\Seeders\DemoCustomerSeeder;
use Illuminate\Support\Carbon;

class AccountAndAuthorizationTest extends AuthTestCase
{
    // ---- authorization matrix ----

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
        $this->actingAs($user)->putJson('/api/v1/me/password', ['role' => 'ADMIN', 'current_password' => self::PASSWORD, 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])->assertOk();

        $this->assertSame('CUSTOMER', $user->fresh()->role->value);
        $this->assertEnvelope($this->actingAs($user->fresh())->getJson('/api/v1/admin/ping'), 403, 'forbidden');
    }

    public function test_audit_denial_log_has_no_secrets(): void
    {
        $this->actingAs($this->customer())->getJson('/api/v1/admin/ping');
        $log = AuditLog::where('action', 'authz.denied')->firstOrFail();
        $this->assertSame('/api/v1/admin/ping', $log->after['path']);
    }

    // ---- account endpoints ----

    public function test_account_endpoints_require_auth(): void
    {
        foreach (['overview', 'packages', 'orders', 'payments'] as $p) {
            $this->getJson("/api/v1/account/$p")->assertStatus(401);
        }
    }

    public function test_empty_account_returns_correct_empty_data(): void
    {
        $this->actingAs($this->customer());
        $this->travelTo(Carbon::parse('2026-12-15 10:00:00', 'UTC'));

        $this->getJson('/api/v1/account/overview')->assertOk()->assertExactJson(['data' => [
            'active_packages_count' => 0,
            'active_package' => null,
            'tests_remaining' => ['limited' => 0, 'has_unlimited' => false],
            'nearest_expiry' => null,
            'total_orders' => 0,
            'recent_transactions' => [],
            // VT-2: additive vocabulary block for the dashboard.
            'vocabulary' => ['due_today' => 0, 'new' => 0, 'learning' => 0, 'reviewing' => 0, 'mastered' => 0, 'total' => 0],
            // ADR-018: FREE plan, the month ends at 00:00 on the 1st in Asia/Ho_Chi_Minh (17:00 UTC the day before).
            'plan' => [
                'tier' => 'FREE', 'resets_at' => '2026-12-31T17:00:00+00:00', 'timezone' => 'Asia/Ho_Chi_Minh',
                'quotas' => [
                    'SKILL_TEST' => ['limit' => 3, 'used' => 0, 'open' => 0, 'remaining' => 3],
                    'PART_TEST' => ['limit' => 5, 'used' => 0, 'open' => 0, 'remaining' => 5],
                    'FULL_MOCK' => ['limit' => 1, 'used' => 0, 'open' => 0, 'remaining' => 1],
                ],
            ],
        ]]);
        foreach (['packages', 'orders', 'payments'] as $p) {
            $this->getJson("/api/v1/account/$p")->assertOk()->assertJsonPath('data', [])->assertJsonPath('meta.total', 0);
        }
    }

    public function test_overview_and_packages_with_data_are_owner_scoped(): void
    {
        $user = $this->customer();
        $other = $this->customer();

        UserEntitlement::factory()->create(['user_id' => $user->id, 'tests_total' => 10, 'tests_used' => 4, 'expires_at' => now()->addDays(30)]);
        UserEntitlement::factory()->create(['user_id' => $user->id, 'tests_total' => 5, 'tests_used' => 0, 'expires_at' => now()->addDays(10)]);
        UserEntitlement::factory()->create(['user_id' => $user->id, 'is_unlimited_tests' => true, 'tests_total' => null]);
        UserEntitlement::factory()->expired()->create(['user_id' => $user->id]);
        UserEntitlement::factory()->exhausted()->create(['user_id' => $user->id]);
        UserEntitlement::factory()->create(['user_id' => $user->id, 'expires_at' => now()->subHour()]); // lapsed by date, stale status
        UserEntitlement::factory()->create(['user_id' => $other->id, 'tests_total' => 999]);
        Order::factory()->count(2)->create(['user_id' => $user->id]);
        Order::factory()->create(['user_id' => $other->id]);
        Payment::factory()->create(['order_id' => Order::where('user_id', $user->id)->first()->id]);

        $this->actingAs($user);
        $o = $this->getJson('/api/v1/account/overview')->assertOk()->json('data');
        $this->assertSame(3, $o['active_packages_count']);
        $this->assertSame(11, $o['tests_remaining']['limited']); // 6 + 5, other user's 999 excluded
        $this->assertTrue($o['tests_remaining']['has_unlimited']);
        $this->assertSame(2, $o['total_orders']);
        $this->assertCount(1, $o['recent_transactions']);
        $this->assertSame(now()->addDays(10)->toDateString(), substr($o['nearest_expiry'], 0, 10));
        $this->assertSame(5, $o['active_package']['tests_total']); // earliest expiry first

        $active = $this->getJson('/api/v1/account/packages?status=active')->assertOk();
        $this->assertSame(3, $active->json('meta.total'));
        $this->assertEqualsCanonicalizing(['ACTIVE'], array_unique(array_column($active->json('data'), 'state')));

        $expired = $this->getJson('/api/v1/account/packages?status=expired')->assertOk();
        $this->assertSame(3, $expired->json('meta.total'));
        $this->assertEqualsCanonicalizing(['EXPIRED', 'EXHAUSTED'], array_unique(array_column($expired->json('data'), 'state')));

        $this->assertSame(6, $this->getJson('/api/v1/account/packages')->json('meta.total'));
        $this->getJson('/api/v1/account/packages?status=bogus')->assertStatus(422);
        $this->getJson('/api/v1/account/packages?per_page=500')->assertStatus(422);
    }

    public function test_orders_and_payments_are_owner_scoped_with_snapshots_and_no_idor(): void
    {
        $user = $this->customer();
        $other = $this->customer();
        $mine = Order::factory()->create(['user_id' => $user->id, 'total_amount' => 5900, 'subtotal_amount' => 5900]);
        OrderItem::factory()->create(['order_id' => $mine->id, 'package_name' => 'Snapshot Name', 'unit_price_amount' => 5900, 'line_total_amount' => 5900]);
        $theirs = Order::factory()->create(['user_id' => $other->id]);
        $myPay = Payment::factory()->paid()->create(['order_id' => $mine->id]);
        Payment::factory()->create(['order_id' => $theirs->id]);

        $this->actingAs($user);
        $orders = $this->getJson('/api/v1/account/orders')->assertOk();
        $this->assertSame([$mine->public_id], array_column($orders->json('data'), 'id'));
        $orders->assertJsonPath('data.0.items.0.package_name', 'Snapshot Name')
            ->assertJsonPath('data.0.items.0.unit_price', ['amount' => 5900, 'currency' => 'USD'])
            ->assertJsonPath('data.0.total', ['amount' => 5900, 'currency' => 'USD']);

        $pays = $this->getJson('/api/v1/account/payments')->assertOk();
        $this->assertSame([$myPay->public_id], array_column($pays->json('data'), 'id'));
        $pays->assertJsonPath('data.0.order_id', $mine->public_id);
        $this->assertStringNotContainsString('raw_payload', $pays->getContent());
        $this->assertStringNotContainsString($theirs->public_id, $pays->getContent().$orders->getContent());

        // IDOR on order detail.
        $this->getJson('/api/v1/account/orders/'.$mine->public_id)->assertOk()->assertJsonPath('data.id', $mine->public_id);
        $this->assertEnvelope($this->getJson('/api/v1/account/orders/'.$theirs->public_id), 404, 'not_found');
    }

    public function test_order_policy_denies_non_owner(): void
    {
        $owner = $this->customer();
        $stranger = $this->customer();
        $order = Order::factory()->create(['user_id' => $owner->id]);
        $this->assertTrue($owner->can('view', $order));
        $this->assertFalse($stranger->can('view', $order));
        $this->assertFalse($stranger->can('view', Payment::factory()->create(['order_id' => $order->id])));
        $this->assertFalse($stranger->can('view', UserEntitlement::factory()->create(['user_id' => $owner->id])));
    }

    // ---- seeders ----

    public function test_demo_customer_seeder_skips_when_unset_and_seeds_from_env_config(): void
    {
        config(['platform.seed_demo_customer_email' => null, 'platform.seed_demo_customer_password' => null]);
        $this->seed(DemoCustomerSeeder::class);
        $this->assertDatabaseCount('users', 0);

        config(['platform.seed_demo_customer_email' => 'Demo@Example.test', 'platform.seed_demo_customer_password' => 'DemoPassw0rd!x']);
        $this->seed(DemoCustomerSeeder::class);
        $this->seed(DemoCustomerSeeder::class); // idempotent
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
