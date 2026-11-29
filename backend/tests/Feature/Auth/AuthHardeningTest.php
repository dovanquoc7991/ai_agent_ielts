<?php

namespace Tests\Feature\Auth;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AuthHardeningTest extends AuthTestCase
{
    public function test_a_bearer_header_is_ignored_and_gives_401_not_500(): void
    {
        $this->assertEnvelope(
            $this->withHeader('Authorization', 'Bearer not-a-real-token')->getJson('/api/v1/me'),
            401, 'unauthenticated',
        );
    }

    public function test_request_ids_longer_than_36_characters_are_replaced(): void
    {
        $long = str_repeat('a', 40);
        $short = str_repeat('b', 36);

        $this->assertNotSame($long, $this->withHeader('X-Request-Id', $long)->getJson('/api/health')->headers->get('X-Request-Id'));
        $this->assertSame($short, $this->withHeader('X-Request-Id', $short)->getJson('/api/health')->headers->get('X-Request-Id'));
    }

    public function test_password_limit_counts_bytes_for_accented_characters(): void
    {
        // 40 characters but 114 bytes (3 + 37 x 3): bcrypt would silently ignore everything after byte 72.
        $password = 'Aa1'.str_repeat('ệ', 37);
        $this->assertSame(40, mb_strlen($password));
        $this->assertGreaterThan(72, strlen($password));

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Lan', 'email' => 'lan@example.test', 'password' => $password, 'password_confirmation' => $password,
            'accept_terms' => true,
        ])->assertStatus(422)->assertJsonValidationErrors('password');
    }

    public function test_expired_sessions_are_not_listed(): void
    {
        $user = $this->customer();
        $row = fn (int $at) => ['id' => Str::random(40), 'user_id' => $user->id, 'ip_address' => '10.0.0.1', 'user_agent' => 'UA', 'payload' => '', 'last_activity' => $at];
        config(['session.driver' => 'database']);
        DB::table('sessions')->insert($row(time()));
        DB::table('sessions')->insert($row(time() - (int) config('session.lifetime') * 60 - 60));

        $this->actingAs($user)->getJson('/api/v1/me/sessions')->assertOk()->assertJsonCount(1, 'data');
    }
}
