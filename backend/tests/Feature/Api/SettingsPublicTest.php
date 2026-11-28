<?php

namespace Tests\Feature\Api;

use App\Models\WebsiteSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SettingsPublicTest extends TestCase
{
    use RefreshDatabase;

    public function test_exposes_only_public_settings_and_busts_cache(): void
    {
        WebsiteSetting::factory()->create(['key' => 'site_name', 'value' => 'Acme']);
        WebsiteSetting::factory()->private()->create(['key' => 'bank_details', 'value' => 'secret']);

        $this->getJson('/api/v1/settings/public')->assertOk()
            ->assertExactJson(['data' => ['site_name' => 'Acme']]);

        WebsiteSetting::where('key', 'site_name')->first()->update(['value' => 'Beta']);

        $this->getJson('/api/v1/settings/public')->assertJsonPath('data.site_name', 'Beta');
    }

    public function test_empty_settings_is_an_object(): void
    {
        $this->get('/api/v1/settings/public', ['Accept' => 'application/json'])
            ->assertOk()->assertContent('{"data":{}}');
    }
}
