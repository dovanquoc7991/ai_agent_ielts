<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\ResetPasswordNotification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;

class PasswordResetTest extends AuthTestCase
{
    public function test_forgot_response_is_identical_for_known_and_unknown_email(): void
    {
        Notification::fake();
        $user = $this->customer(['email' => 'bob@example.test']);

        $known = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'bob@example.test']);
        $unknown = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'ghost@example.test']);

        $known->assertStatus(202);
        $unknown->assertStatus(202);
        $a = $known->json();
        $b = $unknown->json();
        $this->assertSame($a, $b);
        $this->assertSame(['message'], array_keys($a));

        Notification::assertSentTo($user, ResetPasswordNotification::class);
        Notification::assertCount(1);
    }

    public function test_forgot_is_throttled(): void
    {
        Notification::fake();
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/v1/auth/forgot-password', ['email' => 'bob@example.test'])->assertStatus(202);
        }
        $r = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'bob@example.test']);
        $this->assertEnvelope($r, 429, 'rate_limited');
        $r->assertHeader('Retry-After');
    }

    public function test_forgot_validates_format_only(): void
    {
        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nope'])->assertStatus(422);
    }

    public function test_reset_link_points_to_frontend_and_token_works_once(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);
        $token = Password::broker()->createToken($user);
        $url = (new ResetPasswordNotification($token))->toMail($user)->actionUrl;
        $this->assertStringStartsWith(config('site.frontend_url').'/reset-password?', $url);
        $this->assertStringContainsString('token='.$token, $url);

        $payload = ['token' => $token, 'email' => 'bob@example.test', 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'];
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertOk();
        $this->assertTrue(Hash::check('NewStr0ngPass!', $user->fresh()->password));

        // Reuse of the same token fails.
        $r = $this->postJson('/api/v1/auth/reset-password', ['password' => 'AnotherStr0ng1!', 'password_confirmation' => 'AnotherStr0ng1!'] + $payload);
        $r->assertStatus(422)->assertJsonValidationErrors('token');
        $this->assertTrue(Hash::check('NewStr0ngPass!', $user->fresh()->password));
    }

    public function test_reset_rejects_bad_token_wrong_email_and_weak_password(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);
        $token = Password::broker()->createToken($user);
        $good = ['password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'];

        $this->postJson('/api/v1/auth/reset-password', ['token' => 'bogus', 'email' => 'bob@example.test'] + $good)->assertStatus(422);
        $this->postJson('/api/v1/auth/reset-password', ['token' => $token, 'email' => 'ghost@example.test'] + $good)->assertStatus(422);
        $this->postJson('/api/v1/auth/reset-password', ['token' => $token, 'email' => 'bob@example.test', 'password' => 'weak', 'password_confirmation' => 'weak'])
            ->assertStatus(422)->assertJsonValidationErrors('password');
        $this->assertTrue(Hash::check(self::PASSWORD, $user->fresh()->password));
    }

    public function test_expired_token_is_rejected(): void
    {
        $user = $this->customer(['email' => 'bob@example.test']);
        $token = Password::broker()->createToken($user);
        $this->travel(61)->minutes();

        $this->postJson('/api/v1/auth/reset-password', ['token' => $token, 'email' => 'bob@example.test', 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])
            ->assertStatus(422);
    }

    public function test_reset_revokes_all_sessions(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->customer(['email' => 'bob@example.test']);
        $other = $this->customer();
        foreach (['a', 'b'] as $k) {
            DB::table('sessions')->insert(['id' => str_repeat($k, 40), 'user_id' => $user->id, 'payload' => '', 'last_activity' => time()]);
        }
        DB::table('sessions')->insert(['id' => str_repeat('c', 40), 'user_id' => $other->id, 'payload' => '', 'last_activity' => time()]);
        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', ['token' => $token, 'email' => 'bob@example.test', 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])->assertOk();

        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $other->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.password_reset', 'actor_id' => $user->id]);
        $this->assertNotSame(User::find($user->id)->remember_token, $user->remember_token);
    }
}
