<?php

namespace Tests\Feature\Admin;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Exceptions\ApiProblemException;
use App\Models\User;
use App\Services\Admin\UserAdminService;
use Illuminate\Support\Facades\DB;

class AdminUserTest extends AdminTestCase
{
    private const URL = '/api/v1/admin/users';

    public function test_list_search_filters_and_pagination(): void
    {
        $ann = User::factory()->create(['name' => 'Ann Lee', 'email' => 'ann@example.test']);
        User::factory()->create(['name' => 'Bob Rayzor', 'email' => 'bob@example.test']);
        User::factory()->suspended()->create(['name' => 'Cy Sus', 'email' => 'cy@example.test']);
        User::factory()->unverified()->create(['name' => 'Dee Un', 'email' => 'dee@example.test']);
        $this->asAdmin();

        $this->getJson(self::URL)->assertOk()->assertJsonPath('meta.total', 5);
        $this->getJson(self::URL.'?q=ann@')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $ann->id);
        $this->getJson(self::URL.'?q=Rayzor')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?role=ADMIN')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $this->admin->id);
        $this->getJson(self::URL.'?status=SUSPENDED')->assertJsonCount(1, 'data')->assertJsonPath('data.0.email', 'cy@example.test');
        $this->getJson(self::URL.'?verified=0')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?per_page=2')->assertJsonCount(2, 'data')->assertJsonPath('meta.last_page', 3);
        $this->getJson(self::URL.'?role=ROOT')->assertStatus(422);
        $this->getJson(self::URL.'?q=%25')->assertOk(); // wildcard chars are stripped, not interpreted
        $this->assertArrayNotHasKey('password', $this->getJson(self::URL)->json('data.0'));
    }

    public function test_detail_shows_entitlements_and_orders_summary(): void
    {
        $customer = $this->customer();
        $paid = $this->placeOrder($customer, [$this->pkg(['price_amount' => 5000])]);
        $this->pay($paid);
        $this->placeOrder($customer, [$this->pkg(['price_amount' => 3000])]); // stays PENDING

        $this->asAdmin()->getJson(self::URL.'/'.$customer->id)->assertOk()
            ->assertJsonPath('data.orders_summary.count', 2)
            ->assertJsonPath('data.orders_summary.by_status.CONFIRMED', 1)
            ->assertJsonPath('data.orders_summary.by_status.PENDING', 1)
            ->assertJsonPath('data.orders_summary.total_paid.amount', 5000)
            ->assertJsonCount(1, 'data.entitlements')
            ->assertJsonPath('data.entitlements.0.state', 'ACTIVE')
            ->assertJsonCount(2, 'data.recent_orders')
            ->assertJsonMissingPath('data.password');
        $this->getJson(self::URL.'/999999')->assertNotFound();
    }

    public function test_suspend_requires_reason_revokes_sessions_and_is_audited(): void
    {
        $customer = $this->customer();
        $customer->forceFill(['remember_token' => $token = str_repeat('r', 60)])->saveQuietly();
        config(['session.driver' => 'database']);
        DB::table('sessions')->insert(['id' => 'sess-a', 'user_id' => $customer->id, 'ip_address' => '1.1.1.1', 'user_agent' => 'x', 'payload' => 'x', 'last_activity' => time()]);
        $this->asAdmin();

        $this->patchJson(self::URL."/{$customer->id}/status", ['status' => 'SUSPENDED'])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->patchJson(self::URL."/{$customer->id}/status", ['status' => 'BANNED'])->assertStatus(422);

        $this->patchJson(self::URL."/{$customer->id}/status", ['status' => 'SUSPENDED', 'reason' => 'Chargeback abuse'])
            ->assertOk()->assertJsonPath('data.status', 'SUSPENDED');

        $this->assertSame(0, DB::table('sessions')->where('user_id', $customer->id)->count());
        // "Remember me" cookies stop working too.
        $this->assertNotSame($token, $customer->fresh()->remember_token);
        $log = $this->audit('user.suspended', $customer->id);
        $this->assertSame('User', $log->subject_type);
        $this->assertSame('ACTIVE', $log->before['status']);
        $this->assertSame('SUSPENDED', $log->after['status']);
        $this->assertSame('Chargeback abuse', $log->after['reason']);

        // The suspended customer is locked out.
        $this->actingAs($customer->fresh())->getJson('/api/v1/me')->assertForbidden();

        // Re-activation.
        $this->actingAs($this->admin)->patchJson(self::URL."/{$customer->id}/status", ['status' => 'ACTIVE'])->assertOk()->assertJsonPath('data.status', 'ACTIVE');
        $this->audit('user.activated', $customer->id);
    }

    public function test_cannot_suspend_yourself(): void
    {
        $this->asAdmin()->patchJson(self::URL."/{$this->admin->id}/status", ['status' => 'SUSPENDED', 'reason' => 'oops'])
            ->assertStatus(409)->assertJsonPath('reason', 'cannot_suspend_self');
        $this->assertSame(UserStatus::ACTIVE, $this->admin->fresh()->status);
    }

    public function test_last_active_admin_cannot_be_suspended_or_demoted(): void
    {
        // Some other principal (a CLI/system caller, not an admin) tries to remove the only administrator.
        $system = User::factory()->create();
        $svc = app(UserAdminService::class);

        try {
            $svc->setStatus($system, $this->admin, UserStatus::SUSPENDED, 'x');
            $this->fail('expected last_admin');
        } catch (ApiProblemException $e) {
            $this->assertSame('last_admin', $e->apiReason());
        }
        try {
            $svc->setRole($system, $this->admin, Role::CUSTOMER);
            $this->fail('expected last_admin');
        } catch (ApiProblemException $e) {
            $this->assertSame('last_admin', $e->apiReason());
        }
        $this->assertSame(Role::ADMIN, $this->admin->fresh()->role);
        $this->assertSame(UserStatus::ACTIVE, $this->admin->fresh()->status);

        // A SUSPENDED second admin does not count as "another active admin".
        User::factory()->admin()->suspended()->create();
        $this->expectException(ApiProblemException::class);
        $svc->setStatus($system, $this->admin, UserStatus::SUSPENDED, 'x');
    }

    public function test_an_admin_can_suspend_another_admin_while_one_remains(): void
    {
        $other = User::factory()->admin()->create();
        $this->asAdmin()->patchJson(self::URL."/{$other->id}/status", ['status' => 'SUSPENDED', 'reason' => 'left the team'])->assertOk();
        // Now only one active admin remains: the other cannot be touched by anyone else, and the actor cannot self-suspend.
        $this->patchJson(self::URL."/{$this->admin->id}/status", ['status' => 'SUSPENDED', 'reason' => 'no way'])->assertStatus(409);
    }

    public function test_role_change_is_reauthenticated_audited_and_guarded(): void
    {
        $customer = $this->customer(['email_verified_at' => now()]);
        $this->asAdmin();

        $this->patchJson(self::URL."/{$customer->id}/role", ['role' => 'ADMIN'])->assertStatus(422)->assertJsonValidationErrors('current_password');
        $this->patchJson(self::URL."/{$customer->id}/role", ['role' => 'ADMIN', 'current_password' => 'wrong-password'])->assertStatus(422);
        $this->assertSame(Role::CUSTOMER, $customer->fresh()->role);

        $this->patchJson(self::URL."/{$customer->id}/role", ['role' => 'ADMIN', 'current_password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.role', 'ADMIN');
        $log = $this->audit('user.role_changed', $customer->id);
        $this->assertSame('CUSTOMER', $log->before['role']);
        $this->assertSame('ADMIN', $log->after['role']);
        $this->assertStringNotContainsString(self::PASSWORD, json_encode($log->toArray()));

        // Self change blocked.
        $this->patchJson(self::URL."/{$this->admin->id}/role", ['role' => 'CUSTOMER', 'current_password' => self::PASSWORD])
            ->assertStatus(409)->assertJsonPath('reason', 'cannot_change_own_role');
        // Demote the other admin: allowed while the actor remains.
        $this->patchJson(self::URL."/{$customer->id}/role", ['role' => 'CUSTOMER', 'current_password' => self::PASSWORD])->assertOk();
    }

    public function test_promotion_requires_a_verified_active_user(): void
    {
        $unverified = User::factory()->unverified()->create();
        $suspended = User::factory()->suspended()->create();
        $this->asAdmin();
        foreach ([$unverified, $suspended] as $u) {
            $this->patchJson(self::URL."/{$u->id}/role", ['role' => 'ADMIN', 'current_password' => self::PASSWORD])
                ->assertStatus(409)->assertJsonPath('reason', 'role_requires_verified_active');
            $this->assertSame(Role::CUSTOMER, $u->fresh()->role);
        }
    }

    public function test_role_and_other_fields_cannot_be_mass_assigned_through_status(): void
    {
        $customer = $this->customer();
        $this->asAdmin()->patchJson(self::URL."/{$customer->id}/status", ['status' => 'SUSPENDED', 'reason' => 'abuse', 'role' => 'ADMIN', 'email' => 'x@x.test'])->assertOk();
        $fresh = $customer->fresh();
        $this->assertSame(Role::CUSTOMER, $fresh->role);
        $this->assertSame($customer->email, $fresh->email);
        // There is no generic user update route at all.
        $this->patchJson(self::URL."/{$customer->id}", ['role' => 'ADMIN'])->assertStatus(405);
        $this->putJson(self::URL."/{$customer->id}", ['role' => 'ADMIN'])->assertStatus(405);
        $this->deleteJson(self::URL."/{$customer->id}")->assertStatus(405);
    }
}
