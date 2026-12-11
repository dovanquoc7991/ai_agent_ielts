<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\Faq;
use App\Models\WebsiteSetting;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** Inputs that used to reach MySQL and fail with a 500 (or misbehave silently) now get a clear answer. */
class AdminInputHardeningTest extends AdminTestCase
{
    public function test_faq_reorder_needs_a_list_and_oversized_ids_are_not_found(): void
    {
        $a = Faq::factory()->create(['scope' => 'home']);
        $this->asAdmin()->postJson('/api/v1/admin/faqs/reorder', ['scope' => 'home', 'ids' => ['x' => $a->id]])
            ->assertStatus(422)->assertJsonValidationErrors('ids');

        $this->getJson('/api/v1/admin/users/99999999999999999999')->assertNotFound();
        $this->getJson('/api/v1/admin/not-a-resource/99999999999999999999')->assertNotFound();
    }

    public function test_audit_action_wildcard_keeps_underscores_literal(): void
    {
        AuditLog::factory()->create(['action' => 'auth.login_failed']);
        AuditLog::factory()->create(['action' => 'auth.loginXfailed']);

        $this->asAdmin()->getJson('/api/v1/admin/audit-logs?action=auth.login_failed*')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.action', 'auth.login_failed');
    }

    public function test_public_settings_cache_is_cleared_only_after_commit(): void
    {
        WebsiteSetting::query()->updateOrCreate(['key' => 'site_name'], ['group' => 'general', 'value' => 'Old', 'is_public' => true]);
        WebsiteSetting::publicMap();

        DB::transaction(function () {
            WebsiteSetting::query()->where('key', 'site_name')->firstOrFail()->forceFill(['value' => 'New'])->save();
            $this->assertTrue(Cache::has(WebsiteSetting::PUBLIC_CACHE_KEY), 'not cleared while uncommitted');
        });

        $this->assertFalse(Cache::has(WebsiteSetting::PUBLIC_CACHE_KEY));
        $this->assertSame('New', WebsiteSetting::publicMap()['site_name']);
    }

    public function test_logo_that_gd_cannot_decode_is_rejected_instead_of_stored_raw(): void
    {
        if (! extension_loaded('gd')) {
            $this->markTestSkipped('GD is not installed');
        }
        // Valid signature and IHDR (so the size sniffing passes), but an IDAT that is not zlib data.
        $png = "\x89PNG\r\n\x1a\n".$this->pngChunk('IHDR', pack('NNCCCCC', 32, 32, 8, 0, 0, 0, 0))
            .$this->pngChunk('IDAT', '<html>not image data</html>').$this->pngChunk('IEND', '');

        $this->asAdmin()->postJson('/api/v1/admin/settings/logo', ['logo' => UploadedFile::fake()->createWithContent('logo.png', $png)])
            ->assertStatus(422)->assertJsonValidationErrors('logo');
    }
}
