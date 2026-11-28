<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\Package;
use App\Models\WebsiteSetting;
use App\Services\Admin\LogoService;
use Database\Seeders\WebsiteSettingsSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class AdminSettingsTest extends AdminTestCase
{
    private const URL = '/api/v1/admin/settings';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(WebsiteSettingsSeeder::class);
    }

    public function test_index_shows_private_settings_to_admins_only_with_metadata(): void
    {
        $data = collect($this->asAdmin()->getJson(self::URL)->assertOk()->json('data'))->keyBy('key');
        $this->assertFalse($data['payment_manual_instructions']['is_public']);
        $this->assertTrue($data['site_name']['is_public']);
        $this->assertFalse($data['logo_path']['editable']);
        $this->assertTrue($data['site_name']['editable']);

        $this->getJson(self::URL.'/site_name')->assertOk()->assertJsonPath('data.value', 'IELTS Mock Test Platform');
        $this->getJson(self::URL.'/not_a_key')->assertNotFound();
    }

    public function test_batch_update_changes_public_settings_and_writes_one_audit_row_per_changed_key(): void
    {
        $this->asAdmin()->patchJson(self::URL, ['settings' => [
            'site_name' => '  Acme <b>Prep</b> ', 'contact_email' => 'help@example.test', 'social_facebook' => 'https://facebook.com/acme',
            'tax_rate' => 8.5, 'email_verification_required_for_checkout' => false, 'phone' => '+1 (555) 010-2000',
        ]])->assertOk()->assertJsonCount(6, 'data.changed');

        $this->getJson('/api/v1/settings/public')->assertJsonPath('data.site_name', 'Acme Prep')
            ->assertJsonPath('data.contact_email', 'help@example.test')->assertJsonPath('data.tax_rate', 8.5)
            ->assertJsonPath('data.email_verification_required_for_checkout', false);
        $log = $this->audit('settings.updated', WebsiteSetting::where('key', 'site_name')->value('id'));
        $this->assertSame('IELTS Mock Test Platform', $log->before['value']);
        $this->assertSame('Acme Prep', $log->after['value']);
        $this->assertSame(6, AuditLog::where('action', 'settings.updated')->count());

        // Unchanged values are not audited again.
        $this->patchJson(self::URL, ['settings' => ['site_name' => 'Acme Prep']])->assertOk()->assertJsonCount(0, 'data.changed');
        $this->assertSame(6, AuditLog::where('action', 'settings.updated')->count());

        $this->putJson(self::URL.'/hero_title', ['value' => 'Practice like it is exam day'])->assertOk()->assertJsonPath('data.value', 'Practice like it is exam day');
        $this->deleteJson(self::URL.'/hero_title')->assertOk()->assertJsonPath('data.value', '');
    }

    public function test_validation_per_key(): void
    {
        $this->asAdmin();
        $bad = [
            ['unknown_key', 'x'], ['logo_path', 'x.png'], ['faq', []], ['site_name', ''], ['site_name', str_repeat('a', 121)],
            ['contact_email', 'not-an-email'], ['social_x', 'javascript:alert(1)'], ['social_x', 'ftp://example.test/x'],
            ['social_youtube', '//example.test'], ['og_image', 'data:text/html;base64,AAAA'], ['currency', 'usd'], ['currency', 'ZZZ'], ['currency', 'US'],
            ['tax_rate', 101], ['tax_rate', 'abc'], ['phone', 'call me'], ['email_verification_required_for_checkout', 'maybe'],
            ['payment_manual_instruction_fields', [['label' => 'IBAN']]], ['payment_manual_instruction_fields', 'text'],
            ['payment_manual_instructions', str_repeat('x', 2001)],
        ];
        foreach ($bad as [$key, $value]) {
            $res = $this->patchJson(self::URL, ["settings" => [$key => $value]])->assertStatus(422);
            $this->assertNotEmpty(array_filter(array_keys($res->json("errors")), fn ($k) => str_starts_with($k, "settings.$key")), $key);
        }
        $this->patchJson(self::URL, ['settings' => []])->assertStatus(422);
        $this->patchJson(self::URL, [])->assertStatus(422);
        $this->putJson(self::URL.'/logo_path', ['value' => 'x'])->assertStatus(422);
        $this->putJson(self::URL.'/ghost', ['value' => 'x'])->assertNotFound();

        // Atomic: one bad key rejects the whole batch.
        $this->patchJson(self::URL, ['settings' => ['site_name' => 'Changed', 'contact_email' => 'bad']])->assertStatus(422);
        $this->assertSame('IELTS Mock Test Platform', WebsiteSetting::where('key', 'site_name')->value('value'));

        foreach ([['social_x', 'https://x.com/acme'], ['currency', 'EUR'], ['og_image', 'http://cdn.example.test/og.png'], ['tax_rate', null]] as [$key, $value]) {
            $this->patchJson(self::URL, ['settings' => [$key => $value]])->assertOk();
        }
    }

    public function test_private_settings_never_leak_through_public_endpoints(): void
    {
        $this->asAdmin()->patchJson(self::URL, ['settings' => [
            'payment_manual_instructions' => 'IBAN DE00 1234 SECRET-BANK',
            'payment_manual_instruction_fields' => [['label' => 'IBAN', 'value' => 'DE00 1234']],
        ]])->assertOk();

        $this->assertFalse((bool) WebsiteSetting::where('key', 'payment_manual_instructions')->value('is_public'));
        $this->getJson(self::URL.'/payment_manual_instructions')->assertJsonPath('data.value', 'IBAN DE00 1234 SECRET-BANK')->assertJsonPath('data.is_public', false);

        foreach (['/api/v1/settings/public', '/api/v1/payment-methods', '/api/v1/packages', '/api/v1/faqs', '/api/v1/sitemap-data'] as $url) {
            $body = $this->getJson($url)->getContent();
            $this->assertStringNotContainsString('SECRET-BANK', $body, $url);
            $this->assertStringNotContainsString('payment_manual', $body, $url);
        }

        // Defence in depth: even a row wrongly flagged public is filtered by the private-key list.
        WebsiteSetting::where('key', 'payment_manual_instructions')->update(['is_public' => true]);
        \Illuminate\Support\Facades\Cache::forget(WebsiteSetting::PUBLIC_CACHE_KEY);
        $this->assertArrayNotHasKey('payment_manual_instructions', $this->getJson('/api/v1/settings/public')->json('data'));
        // ...and the next admin write restores the flag.
        $this->actingAs($this->admin)->patchJson(self::URL, ['settings' => ['payment_manual_instructions' => 'New text']])->assertOk();
        $this->assertFalse((bool) WebsiteSetting::where('key', 'payment_manual_instructions')->value('is_public'));
    }

    public function test_private_values_are_redacted_in_the_audit_trail(): void
    {
        $this->asAdmin()->patchJson(self::URL, ['settings' => ['payment_manual_instructions' => 'IBAN DE00 SUPERSECRET']])->assertOk();
        $log = $this->audit('settings.updated');
        $this->assertSame('payment_manual_instructions', $log->after['key']);
        $this->assertStringNotContainsString('SUPERSECRET', json_encode($log->toArray()));
        $this->assertFalse($log->after['is_public']);
    }

    public function test_currency_is_locked_after_orders_and_syncs_packages_before(): void
    {
        $pkg = $this->pkg(['currency' => 'USD']);
        $this->asAdmin()->patchJson(self::URL, ['settings' => ['currency' => 'EUR']])->assertOk();
        $this->assertSame('EUR', Package::find($pkg->id)->currency);
        $this->postJson('/api/v1/admin/packages', $this->validPackage())->assertCreated()->assertJsonPath('data.price.currency', 'EUR');

        $this->setSetting('currency', 'EUR');
        $this->placeOrder($this->customer(), [$pkg->fresh()]);
        $this->patchJson(self::URL, ['settings' => ['currency' => 'GBP']])->assertStatus(409)->assertJsonPath('reason', 'currency_locked');
        $this->assertSame('EUR', WebsiteSetting::where('key', 'currency')->value('value'));
    }

    // ---- logo ----

    private function upload(string $bytes, string $name = 'logo.png')
    {
        \Illuminate\Support\Facades\Cache::flush(); // the upload throttle is 10/min
        return $this->asAdmin()->postJson(self::URL.'/logo', ['logo' => UploadedFile::fake()->createWithContent($name, $bytes)]);
    }

    public function test_logo_upload_stores_a_random_name_and_exposes_an_absolute_url(): void
    {
        $meta = $this->pngChunk('tEXt', "Author\0SECRETAUTHOR").$this->pngChunk('eXIf', 'GPS-DATA');
        $res = $this->upload($this->png(32, 32, $meta), '../../evil.php.png')->assertCreated();

        $path = $res->json('data.logo_path');
        $this->assertMatchesRegularExpression('#^branding/logo-[a-f0-9]{32}\.png$#', $path);
        $this->assertStringNotContainsString('evil', $path);
        Storage::disk('public')->assertExists($path);
        $this->assertStringStartsWith('http', $res->json('data.logo_url'));
        $this->assertStringEndsWith('/storage/'.$path, $res->json('data.logo_url'));

        $stored = Storage::disk('public')->get($path);
        $this->assertStringNotContainsString('SECRETAUTHOR', $stored);
        $this->assertStringNotContainsString('GPS-DATA', $stored);
        $this->assertNotFalse(getimagesizefromstring($stored));

        $pub = $this->getJson('/api/v1/settings/public')->assertOk();
        $pub->assertJsonPath('data.logo_path', $path)->assertJsonPath('data.logo_url', $res->json('data.logo_url'));
        $log = $this->audit('settings.logo_updated');
        $this->assertSame($path, $log->after['logo_path']);
        $this->assertNull($log->before['logo_path']);
    }

    public function test_replacing_the_logo_deletes_only_the_previous_branding_file_and_remove_clears_it(): void
    {
        $first = $this->upload($this->png())->json('data.logo_path');
        $second = $this->upload($this->png(40, 40))->assertCreated()->json('data.logo_path');
        $this->assertNotSame($first, $second);
        Storage::disk('public')->assertMissing($first);
        Storage::disk('public')->assertExists($second);

        $this->deleteJson(self::URL.'/logo')->assertOk()->assertJsonPath('data.logo_url', null);
        Storage::disk('public')->assertMissing($second);
        $this->assertNull($this->getJson('/api/v1/settings/public')->json('data.logo_url'));
        $this->audit('settings.logo_removed');

        // A path that is not one of ours is never deleted.
        Storage::disk('public')->put('keep/me.txt', 'x');
        WebsiteSetting::where('key', 'logo_path')->update(['value' => json_encode('keep/me.txt')]);
        $this->deleteJson(self::URL.'/logo')->assertOk();
        Storage::disk('public')->assertExists('keep/me.txt');
    }

    public function test_logo_rejects_bad_types_svg_oversize_and_garbage(): void
    {
        $svg = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><script>alert(1)</script></svg>';
        $this->upload($svg, 'logo.svg')->assertStatus(422)->assertJsonValidationErrors('logo');
        $this->upload($svg, 'logo.png')->assertStatus(422)->assertJsonValidationErrors('logo'); // lying extension
        $this->upload('<?php echo 1;', 'shell.php')->assertStatus(422)->assertJsonValidationErrors('logo');
        $this->upload('<?php system($_GET["c"]);', 'logo.png')->assertStatus(422);
        $this->upload('GIF89a'.str_repeat("\0", 64), 'logo.gif')->assertStatus(422);
        $this->upload('not an image at all', 'logo.png')->assertStatus(422);
        $this->upload("\x89PNG\r\n\x1a\n".'junk', 'logo.png')->assertStatus(422);
        $this->upload($this->png(8, 8), 'tiny.png')->assertStatus(422)->assertJsonValidationErrors('logo');
        $this->upload($this->png(5000, 20), 'wide.png')->assertStatus(422);

        config(['site.logo_max_kb' => 1]);
        $this->upload($this->png(32, 32, $this->pngChunk('tEXt', str_repeat('A', 3000))))->assertStatus(422)->assertJsonValidationErrors('logo');

        $this->asAdmin()->postJson(self::URL.'/logo', [])->assertStatus(422)->assertJsonValidationErrors('logo');
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->assertNull(WebsiteSetting::where('key', 'logo_path')->value('value'));
    }

    public function test_png_data_after_iend_is_dropped_so_polyglots_do_not_survive(): void
    {
        $path = $this->upload($this->png(32, 32, '', '<?php system($_GET["c"]); ?>'))->assertCreated()->json('data.logo_path');
        $this->assertStringNotContainsString('<?php', Storage::disk('public')->get($path));
    }

    public function test_jpeg_metadata_segments_are_stripped(): void
    {
        $seg = fn (int $marker, string $payload) => "\xFF".chr($marker).pack('n', strlen($payload) + 2).$payload;
        $jpeg = "\xFF\xD8".$seg(0xE0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0")
            .$seg(0xE1, "Exif\0\0GPS-LAT-LONG").$seg(0xFE, 'comment-with-name')
            .$seg(0xE2, "ICC_PROFILE\0\x01\x01profile").$seg(0xDB, str_repeat("\x08", 65))
            ."\xFF\xDA\x00\x04\x00\x00\x11\x22\xFF\xD9";

        $m = new \ReflectionMethod(LogoService::class, 'stripJpeg');
        $out = $m->invoke(new LogoService, $jpeg);

        $this->assertStringNotContainsString('GPS-LAT-LONG', $out);
        $this->assertStringNotContainsString('comment-with-name', $out);
        $this->assertStringContainsString('JFIF', $out);
        $this->assertStringContainsString('ICC_PROFILE', $out);
        $this->assertStringEndsWith("\xFF\xDA\x00\x04\x00\x00\x11\x22\xFF\xD9", $out);
        $this->assertNull($m->invoke(new LogoService, "\xFF\xD8\xFF\xE1\x00\xFF"), 'truncated segment is refused');
    }
}
