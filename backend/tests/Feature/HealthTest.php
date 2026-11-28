<?php

namespace Tests\Feature;

use Carbon\Carbon;
use Tests\TestCase;

class HealthTest extends TestCase
{
    public function test_returns_ok_shape(): void
    {
        $response = $this->getJson('/api/health');

        $response->assertOk()
            ->assertExactJsonStructure(['status', 'time'])
            ->assertJsonPath('status', 'ok');
    }

    public function test_time_is_iso8601(): void
    {
        $time = $this->getJson('/api/health')->json('time');

        $this->assertMatchesRegularExpression(
            '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\+|-)\d{2}:\d{2}$/',
            $time
        );
        $this->assertInstanceOf(Carbon::class, Carbon::parse($time));
    }

    public function test_cors_header_on_get_for_allowed_origins(): void
    {
        foreach (['http://localhost:5173', 'http://127.0.0.1:5173'] as $origin) {
            $this->getJson('/api/health', ['Origin' => $origin])
                ->assertOk()
                ->assertHeader('Access-Control-Allow-Origin', $origin);
        }
    }

    public function test_preflight_allowed(): void
    {
        $response = $this->call('OPTIONS', '/api/health', [], [], [], [
            'HTTP_ORIGIN' => 'http://localhost:5173',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
        ]);

        $this->assertTrue($response->isSuccessful());
        $response->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
    }

    public function test_disallowed_origin_gets_no_cors_header(): void
    {
        $this->getJson('/api/health', ['Origin' => 'http://evil.example'])
            ->assertOk()
            ->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_post_is_405(): void
    {
        $this->postJson('/api/health')->assertStatus(405);
    }
}
