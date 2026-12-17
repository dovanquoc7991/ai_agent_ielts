<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ErrorEnvelopeTest extends TestCase
{
    use RefreshDatabase;

    public function test_unknown_api_route_is_404_envelope_with_request_id_header(): void
    {
        $res = $this->get('/api/v1/nope')->assertNotFound()
            ->assertJsonPath('code', 'not_found')
            ->assertJsonStructure(['message', 'code', 'request_id']);

        $this->assertSame($res->json('request_id'), $res->headers->get('X-Request-Id'));
        $this->assertArrayNotHasKey('errors', $res->json());
    }

    public function test_wrong_method_is_405_envelope(): void
    {
        $this->postJson('/api/v1/settings/public')->assertStatus(405)->assertJsonPath('code', 'method_not_allowed');
    }

    public function test_inbound_request_id_is_echoed_and_unsafe_one_replaced(): void
    {
        $this->getJson('/api/v1/settings/public', ['X-Request-Id' => 'abc-12345678'])
            ->assertHeader('X-Request-Id', 'abc-12345678');

        $bad = $this->getJson('/api/v1/settings/public', ['X-Request-Id' => "x y\nz"]);
        $this->assertMatchesRegularExpression('/^[0-9A-Z]{26}$/', $bad->headers->get('X-Request-Id'));
    }

    public function test_unhandled_exception_is_500_without_leaking_details(): void
    {
        config(['app.debug' => false]);
        Route::middleware('api')->get('/api/v1/_boom', fn () => throw new \RuntimeException('secret detail'));

        $this->getJson('/api/v1/_boom')->assertStatus(500)
            ->assertJsonPath('code', 'server_error')
            ->assertJsonMissing(['message' => 'secret detail']);
    }

    public function test_unauthenticated_is_401_envelope(): void
    {
        Route::middleware(['api', 'auth:sanctum'])->get('/api/v1/_private', fn () => 'x');

        $this->getJson('/api/v1/_private')->assertUnauthorized()->assertJsonPath('code', 'unauthenticated');
    }

    public function test_rate_limit_is_429_envelope(): void
    {
        for ($i = 0; $i < 60; $i++) {
            $this->getJson('/api/v1/settings/public');
        }

        $this->getJson('/api/v1/settings/public')->assertStatus(429)->assertJsonPath('code', 'rate_limited');
    }

    public function test_a_signed_in_user_has_240_requests_per_minute(): void
    {
        $this->actingAs(User::factory()->create());
        $this->getJson('/api/v1/me')->assertOk()->assertHeader('X-RateLimit-Limit', 240);
    }
}
