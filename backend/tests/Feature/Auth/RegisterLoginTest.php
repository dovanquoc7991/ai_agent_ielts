<?php

namespace Tests\Feature\Auth;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Models\AuditLog;
use App\Models\User;
use App\Notifications\VerifyEmailNotification;
use Illuminate\Auth\Events\Login;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;

class RegisterLoginTest extends AuthTestCase
{
    private function reg(array $o = []): array
    {
        return $o + ['name' => 'Ann Lee', 'email' => 'Ann@Example.test', 'password' => self::PASSWORD, 'password_confirmation' => self::PASSWORD, 'accept_terms' => true];
    }

    public function test_register_creates_hashed_unverified_customer_and_queues_verification(): void
    {
        Notification::fake();

        $this->postJson('/api/v1/auth/register', $this->reg())
            ->assertCreated()
            ->assertJsonPath('data.email', 'ann@example.test')
            ->assertJsonPath('data.role', 'CUSTOMER')
            ->assertJsonPath('data.email_verified', false)
            ->assertJsonMissingPath('data.password');

        $user = User::where('email', 'ann@example.test')->firstOrFail();
        $this->assertNotSame(self::PASSWORD, $user->password);
        $this->assertTrue(Hash::check(self::PASSWORD, $user->password));
        $this->assertSame(Role::CUSTOMER, $user->role);
        $this->assertAuthenticatedAs($user, 'web');
        Notification::assertSentTo($user, VerifyEmailNotification::class);
    }

    public function test_register_ignores_role_and_status_from_input(): void
    {
        Notification::fake();

        $this->postJson('/api/v1/auth/register', $this->reg(['role' => 'ADMIN', 'status' => 'SUSPENDED', 'email_verified_at' => now()->toDateTimeString()]))
            ->assertCreated()->assertJsonPath('data.role', 'CUSTOMER')->assertJsonPath('data.email_verified', false);

        $user = User::where('email', 'ann@example.test')->firstOrFail();
        $this->assertSame(Role::CUSTOMER, $user->role);
        $this->assertSame(UserStatus::ACTIVE, $user->status);
        $this->assertNull($user->email_verified_at);
    }

    public function test_user_model_does_not_mass_assign_role_or_status(): void
    {
        $user = new User(['name' => 'x', 'email' => 'x@example.test', 'role' => 'ADMIN', 'status' => 'SUSPENDED']);
        $this->assertNull($user->getAttribute('role'));
        $this->assertNull($user->getAttribute('status'));
    }

    public function test_register_validation(): void
    {
        $this->postJson('/api/v1/auth/register', $this->reg(['password' => 'short1A', 'password_confirmation' => 'short1A']))
            ->assertStatus(422)->assertJsonValidationErrors('password');
        $this->postJson('/api/v1/auth/register', $this->reg(['password' => 'alllowercase123', 'password_confirmation' => 'alllowercase123']))
            ->assertStatus(422)->assertJsonValidationErrors('password');
        $this->postJson('/api/v1/auth/register', $this->reg(['password_confirmation' => 'Different1234']))
            ->assertStatus(422)->assertJsonValidationErrors('password');
        $this->postJson('/api/v1/auth/register', $this->reg(['email' => 'nope']))
            ->assertStatus(422)->assertJsonValidationErrors('email');

        $this->customer(['email' => 'ann@example.test']);
        $this->postJson('/api/v1/auth/register', $this->reg())->assertStatus(422)->assertJsonValidationErrors('email');
    }

    public function test_register_is_throttled(): void
    {
        Notification::fake();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/register', $this->reg(['email' => "u$i@example.test"]))->assertCreated();
            auth('web')->logout();
        }
        $r = $this->postJson('/api/v1/auth/register', $this->reg(['email' => 'u9@example.test']));
        $this->assertEnvelope($r, 429, 'rate_limited');
        $r->assertHeader('Retry-After');
    }

    public function test_login_success_sets_session_and_me_works(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);

        $this->postJson('/api/v1/auth/login', ['email' => 'BOB@example.test', 'password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.id', $user->id);

        $this->assertAuthenticatedAs($user, 'web');
        $this->assertNotNull($user->fresh()->last_login_at);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.login', 'actor_id' => $user->id]);
    }

    public function test_login_with_remember_sets_a_30_day_recaller_cookie(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);

        $r = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD, 'remember' => true])
            ->assertOk();

        $recaller = Auth::guard('web')->getRecallerName();
        $cookie = collect($r->headers->getCookies())->first(fn ($c) => $c->getName() === $recaller);
        $this->assertNotNull($cookie, 'remember cookie missing');
        $this->assertEqualsWithDelta(now()->addDays(30)->getTimestamp(), $cookie->getExpiresTime(), 60);
        $this->assertNotNull($user->fresh()->remember_token);
    }

    public function test_login_without_remember_sets_no_recaller_cookie(): void
    {
        $this->customer(['email' => 'bob@example.test']);

        $r = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();

        $r->assertCookieMissing(Auth::guard('web')->getRecallerName());
    }

    public function test_login_rejects_a_non_boolean_remember(): void
    {
        $this->customer(['email' => 'bob@example.test']);

        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD, 'remember' => 'forever'])
            ->assertStatus(422)->assertJsonValidationErrors('remember');
        $this->assertGuest('web');
    }

    public function test_login_regenerates_session_id(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        $this->withSession(['_probe' => 1]);
        $before = null;
        $this->app['events']->listen(Login::class, function () use (&$before) {
            $before = session()->getId();
        });

        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();

        $this->assertNotNull($before);
        $this->assertNotSame($before, session()->getId());
    }

    public function test_login_failures_are_indistinguishable(): void
    {
        $this->customer(['email' => 'bob@example.test']);

        $wrongPw = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!']);
        $unknown = $this->postJson('/api/v1/auth/login', ['email' => 'ghost@example.test', 'password' => 'WrongPassw0rd!']);

        $wrongPw->assertStatus(422);
        $unknown->assertStatus(422);
        $a = $wrongPw->json();
        $b = $unknown->json();
        unset($a['request_id'], $b['request_id']);
        $this->assertSame($a, $b);
        $this->assertSame('Invalid credentials.', $a['errors']['email'][0]);
        $this->assertGuest('web');
        $this->assertSame(2, AuditLog::where('action', 'auth.login_failed')->count());
        $this->assertStringNotContainsString(self::PASSWORD, json_encode(AuditLog::all()->toArray()));
        $this->assertStringNotContainsString('WrongPassw0rd', json_encode(AuditLog::all()->toArray()));
    }

    public function test_suspended_user_cannot_login_with_correct_password(): void
    {
        $this->customer(['email' => 'sus@example.test', 'status' => UserStatus::SUSPENDED]);

        $r = $this->postJson('/api/v1/auth/login', ['email' => 'sus@example.test', 'password' => self::PASSWORD]);
        $this->assertEnvelope($r, 403, 'forbidden');
        $this->assertGuest('web');
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.login_blocked_suspended']);
    }

    public function test_suspended_user_with_wrong_password_sees_generic_error(): void
    {
        $this->customer(['email' => 'sus@example.test', 'status' => UserStatus::SUSPENDED]);
        $this->postJson('/api/v1/auth/login', ['email' => 'sus@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
    }

    public function test_existing_session_of_newly_suspended_user_is_rejected(): void
    {
        $user = $this->customer(['status' => UserStatus::SUSPENDED]);
        $r = $this->actingAs($user)->getJson('/api/v1/me');
        $this->assertEnvelope($r, 403, 'forbidden');
    }

    public function test_login_throttle_returns_429_envelope_and_audits_lockout(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
        }
        $r = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD]);
        $this->assertEnvelope($r, 429, 'rate_limited');
        $r->assertHeader('Retry-After');
        $this->assertSame(1, AuditLog::where('action', 'auth.login_locked_out')->count());

        // A different email from the same IP is not locked out by the per-email bucket.
        $this->postJson('/api/v1/auth/login', ['email' => 'other@example.test', 'password' => 'x'])->assertStatus(422);
    }

    public function test_successful_logins_never_count_toward_the_limit(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        for ($i = 0; $i < 12; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();
            auth('web')->logout();
        }
        $this->assertSame(0, AuditLog::where('action', 'auth.login_locked_out')->count());
    }

    public function test_success_clears_the_failed_attempt_counter(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        for ($i = 0; $i < 4; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
        }
        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();
        auth('web')->logout();

        // Counter was reset: 5 more failures are allowed before the lockout.
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
        }
        $this->assertEnvelope($this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!']), 429, 'rate_limited');
    }

    public function test_locked_out_login_is_rejected_even_with_correct_password_then_recovers_after_cooldown(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
        }

        $r = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD]);
        $this->assertEnvelope($r, 429, 'rate_limited');
        $this->assertGreaterThanOrEqual(1, (int) $r->headers->get('Retry-After'));
        $this->assertLessThanOrEqual(60, (int) $r->headers->get('Retry-After'));
        $this->assertGuest('web');
        // Blocked attempts do not extend the lockout or write extra audit rows.
        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertStatus(429);
        $this->assertSame(1, AuditLog::where('action', 'auth.login_locked_out')->count());

        $this->travel(61)->seconds();

        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();
        $this->assertAuthenticatedAs(User::where('email', 'bob@example.test')->first(), 'web');
    }

    public function test_lockout_response_is_identical_for_unknown_email(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
            $this->postJson('/api/v1/auth/login', ['email' => 'ghost@example.test', 'password' => 'WrongPassw0rd!'])->assertStatus(422);
        }
        $a = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => 'WrongPassw0rd!']);
        $b = $this->postJson('/api/v1/auth/login', ['email' => 'ghost@example.test', 'password' => 'WrongPassw0rd!']);
        $this->assertEnvelope($a, 429, 'rate_limited');
        $this->assertEnvelope($b, 429, 'rate_limited');
        $x = $a->json();
        $y = $b->json();
        unset($x['request_id'], $y['request_id']);
        $this->assertSame($x, $y);
    }

    public function test_per_ip_cap_counts_failures_only(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        // 30 failures spread over distinct emails (never tripping the per-email bucket) exhaust the per-IP cap.
        for ($i = 0; $i < 30; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => "u$i@example.test", 'password' => 'x'])->assertStatus(422);
        }
        $this->assertEnvelope($this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD]), 429, 'rate_limited');
    }

    public function test_login_requires_stateful_origin(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        $r = $this->withoutHeader('Origin')->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD]);
        $this->assertEnvelope($r, 403, 'forbidden');
    }

    public function test_logout_ends_session_and_is_idempotent(): void
    {
        $user = $this->customer();
        $this->actingAs($user)->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->assertGuest('web');
        $this->postJson('/api/v1/auth/logout')->assertNoContent();
    }

    public function test_csrf_is_enforced_for_stateful_requests(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        $this->app['env'] = 'local'; // CSRF check is skipped only when running unit tests

        $r = $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD]);
        $this->assertEnvelope($r, 419, 'csrf_token_mismatch');
    }

    public function test_csrf_cookie_endpoint_is_available(): void
    {
        $this->get('/sanctum/csrf-cookie')->assertNoContent();
    }

    public function test_sign_up_needs_the_terms_box_and_records_the_accepted_version(): void
    {
        $this->postJson('/api/v1/auth/register', $this->reg(['accept_terms' => false]))
            ->assertStatus(422)->assertJsonValidationErrors('accept_terms');
        $this->assertDatabaseCount('users', 0);

        $this->postJson('/api/v1/auth/register', $this->reg())->assertCreated();
        $user = User::sole();
        $this->assertSame(config('legal.terms_version'), $user->terms_version);
        $this->assertNotNull($user->terms_accepted_at);
    }
}
