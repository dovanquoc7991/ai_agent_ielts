<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

abstract class AuthTestCase extends TestCase
{
    use RefreshDatabase;

    public const PASSWORD = 'Str0ngPassw0rd!';

    protected function setUp(): void
    {
        parent::setUp();
        // Requests from the SPA origin are "stateful" (session + CSRF) in Sanctum.
        $this->withHeader('Origin', 'http://localhost:5173')->withHeader('Accept', 'application/json');
    }

    protected function customer(array $attrs = []): User
    {
        return User::factory()->create($attrs + ['password' => self::PASSWORD]);
    }

    protected function assertEnvelope($response, int $status, string $code): void
    {
        $response->assertStatus($status)->assertJson(['code' => $code])->assertJsonStructure(['message', 'code', 'request_id']);
    }
}
