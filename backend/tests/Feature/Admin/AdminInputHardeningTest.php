<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\CouponCode;
use App\Models\Faq;
use App\Models\WebsiteSetting;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** Inputs that used to reach MySQL and fail with a 500 (or misbehave silently) now get a clear answer. */
class AdminInputHardeningTest extends AdminTestCase
{
    private const COUPONS = '/api/v1/admin/coupons';

    private function coupon(array $over = []): array
    {
        return $over + ['code' => 'cap10', 'discount_type' => 'PERCENT', 'discount_value' => 10];
    }

    public function test_package_validity_is_capped_below_the_2038_timestamp_limit(): void
    {
        $this->asAdmin();
        $sub = fn (string $type, string $unit, int $value) => $this->validPackage([
            'type' => $type, 'tests_total' => null, 'unlimited_tests' => true, 'validity_unit' => $unit, 'validity_value' => $value,
        ]);

        $this->postJson('/api/v1/admin/packages', $sub('YEARLY', 'YEAR', 11))->assertStatus(422)->assertJsonValidationErrors('validity_value');
        $this->postJson('/api/v1/admin/packages', $sub('MONTHLY', 'MONTH', 121))->assertStatus(422)->assertJsonValidationErrors('validity_value');
        $this->postJson('/api/v1/admin/packages', $this->validPackage(['validity_unit' => 'DAY', 'validity_value' => 3651]))
            ->assertStatus(422)->assertJsonValidationErrors('validity_value');
        $this->postJson('/api/v1/admin/packages', $sub('YEARLY', 'YEAR', 10))->assertCreated();
    }

    public function test_coupon_dates_and_limits_outside_the_column_ranges_are_rejected(): void
    {
        $this->asAdmin();
        $this->postJson(self::COUPONS, $this->coupon(['ends_at' => '2099-12-31']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson(self::COUPONS, $this->coupon(['starts_at' => '1969-12-31']))->assertStatus(422)->assertJsonValidationErrors('starts_at');
        $this->postJson(self::COUPONS, $this->coupon(['usage_limit_total' => 5000000000]))->assertStatus(422)->assertJsonValidationErrors('usage_limit_total');
        $this->postJson(self::COUPONS, $this->coupon(['ends_at' => '2037-12-31']))->assertCreated();
    }

    public function test_switching_a_coupon_to_fixed_clears_the_percent_cap(): void
    {
        $id = $this->asAdmin()->postJson(self::COUPONS, $this->coupon(['max_discount_amount' => 500]))->assertCreated()->json('data.id');

        $this->patchJson(self::COUPONS."/$id", ['discount_type' => 'FIXED', 'discount_value' => 1000])->assertOk();

        $this->assertNull(CouponCode::findOrFail($id)->max_discount_amount);

        // Enabling/disabling a FIXED coupon is still audited as a toggle, not as a generic update.
        $this->patchJson(self::COUPONS."/$id", ['is_active' => false])->assertOk();
        $this->audit('coupon.disabled', $id);
        $this->patchJson(self::COUPONS."/$id", ['is_active' => true])->assertOk();
        $this->audit('coupon.enabled', $id);
    }

    public function test_faq_reorder_needs_a_list_and_oversized_ids_are_not_found(): void
    {
        $a = Faq::factory()->create(['scope' => 'home']);
        $this->asAdmin()->postJson('/api/v1/admin/faqs/reorder', ['scope' => 'home', 'ids' => ['x' => $a->id]])
            ->assertStatus(422)->assertJsonValidationErrors('ids');

        $this->getJson('/api/v1/admin/users/99999999999999999999')->assertNotFound();
        $this->getJson('/api/v1/admin/packages/99999999999999999999')->assertNotFound();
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

    public function test_test_provider_payment_cannot_be_confirmed_while_the_provider_is_disabled(): void
    {
        $order = $this->providerOrder($this->customer());
        config(['payments.providers.test.enabled' => false]);

        $this->asAdmin()->postJson('/api/v1/admin/payments/'.$order->payments()->firstOrFail()->public_id.'/confirm')
            ->assertStatus(409)->assertJsonPath('reason', 'not_confirmable');
        $this->assertSame(0, $this->entitlementCount());
    }
}
