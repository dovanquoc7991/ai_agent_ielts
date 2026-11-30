<?php

namespace Tests\Feature\Api;

use App\Models\WebsiteSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SettingsPublicTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Independent of any OAuth credentials in the local .env (ADR-012).
        config(['services.google.client_id' => null, 'services.facebook.client_id' => null]);
    }

    public function test_exposes_only_public_settings_and_busts_cache(): void
    {
        WebsiteSetting::factory()->create(['key' => 'site_name', 'value' => 'Acme']);
        WebsiteSetting::factory()->private()->create(['key' => 'bank_details', 'value' => 'secret']);

        $this->getJson('/api/v1/settings/public')->assertOk()
            ->assertExactJson(['data' => ['site_name' => 'Acme', 'social_providers' => []]]);

        WebsiteSetting::where('key', 'site_name')->first()->update(['value' => 'Beta']);

        $this->getJson('/api/v1/settings/public')->assertJsonPath('data.site_name', 'Beta');
    }

    public function test_no_stored_settings_still_returns_an_object(): void
    {
        $this->get('/api/v1/settings/public', ['Accept' => 'application/json'])
            ->assertOk()->assertContent('{"data":{"social_providers":[]}}');
    }

    public function test_social_providers_lists_only_fully_configured_providers(): void
    {
        config([
            'services.google.client_id' => 'gid', 'services.google.client_secret' => 'gsecret',
            'services.facebook.client_id' => 'fid', 'services.facebook.client_secret' => null,
        ]);

        $this->getJson('/api/v1/settings/public')->assertOk()->assertJsonPath('data.social_providers', ['google']);

        config(['services.facebook.client_secret' => 'fsecret']);
        $this->getJson('/api/v1/settings/public')->assertJsonPath('data.social_providers', ['google', 'facebook']);
    }
}
