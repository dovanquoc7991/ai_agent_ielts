<?php

namespace Tests\Feature\Auth;

use App\Enums\UserStatus;
use Illuminate\Support\Facades\RateLimiter;

class SessionProbeTest extends AuthTestCase
{
    public function test_guest_gets_200_with_null_data_and_no_store(): void
    {
        $r = $this->getJson('/api/v1/auth/session')->assertOk()->assertExactJson(['data' => null]);

        $this->assertStringContainsString('no-store', (string) $r->headers->get('Cache-Control'));
        $this->assertStringContainsString('Cookie', (string) $r->headers->get('Vary'));
        $this->assertNotNull($r->headers->get('X-Request-Id'));
    }

    public function test_guest_response_sets_only_framework_cookies(): void
    {
        $r = $this->getJson('/api/v1/auth/session')->assertOk();

        $names = collect($r->headers->getCookies())->map->getName()->all();
        $allowed = [config('session.cookie'), 'XSRF-TOKEN'];
        $this->assertSame([], array_values(array_diff($names, $allowed)));
        $this->assertStringNotContainsString('user', strtolower((string) $r->getContent()));
    }

    public function test_signed_in_user_gets_same_shape_as_me(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);

        $session = $this->actingAs($user)->getJson('/api/v1/auth/session')->assertOk();
        $me = $this->actingAs($user)->getJson('/api/v1/me')->assertOk();

        $this->assertSame($me->json('data'), $session->json('data'));
        $session->assertJsonPath('data.id', $user->id)->assertJsonPath('data.email', 'bob@example.test');
        foreach (['password', 'remember_token', 'status'] as $k) {
            $session->assertJsonMissingPath("data.$k");
        }
        $this->assertStringContainsString('no-store', (string) $session->headers->get('Cache-Control'));
    }

    public function test_me_still_returns_401_for_guests(): void
    {
        $this->assertEnvelope($this->getJson('/api/v1/me'), 401, 'unauthenticated');
    }

    public function test_logged_in_via_real_login_then_probe_then_logout(): void
    {
        $this->customer(['email' => 'bob@example.test']);
        $this->postJson('/api/v1/auth/login', ['email' => 'bob@example.test', 'password' => self::PASSWORD])->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.email', 'bob@example.test');

        $this->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertExactJson(['data' => null]);
    }

    public function test_suspended_users_session_is_reported_as_null_and_ended(): void
    {
        $user = $this->customer(['status' => UserStatus::SUSPENDED]);

        $this->actingAs($user)->getJson('/api/v1/auth/session')->assertOk()->assertExactJson(['data' => null]);
        $this->assertGuest('web');
    }

    public function test_probe_has_its_own_120_per_minute_limiter_separate_from_global(): void
    {
        RateLimiter::clear('session-probe:127.0.0.1');
        // 70 calls would exceed the guest limit of the `api` limiter.
        for ($i = 0; $i < 70; $i++) {
            $this->getJson('/api/v1/auth/session')->assertOk();
        }
        // The global bucket was never touched by the probe (it would be exhausted at 60 otherwise).
        $this->getJson('/api/v1/settings/public')->assertOk();
    }

    public function test_probe_is_throttled_after_120_per_minute_with_envelope(): void
    {
        for ($i = 0; $i < 120; $i++) {
            $this->getJson('/api/v1/auth/session')->assertOk();
        }
        $r = $this->getJson('/api/v1/auth/session');
        $this->assertEnvelope($r, 429, 'rate_limited');
        $r->assertHeader('Retry-After');
    }

    public function test_other_endpoints_do_not_consume_the_probe_budget(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->getJson('/api/v1/settings/public')->assertOk();
        }
        for ($i = 0; $i < 120; $i++) {
            $this->getJson('/api/v1/auth/session')->assertOk();
        }
    }
}
