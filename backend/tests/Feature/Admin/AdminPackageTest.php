<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\Package;

class AdminPackageTest extends AdminTestCase
{
    private const URL = '/api/v1/admin/packages';

    public function test_create_generates_slug_features_order_currency_and_audit(): void
    {
        $res = $this->asAdmin()->postJson(self::URL, $this->validPackage())->assertCreated();

        $res->assertJsonPath('data.slug', 'pro-pack-20')->assertJsonPath('data.type', 'MONTHLY')->assertJsonPath('data.tier', 'PLUS')
            ->assertJsonPath('data.price.amount', 5900)->assertJsonPath('data.price.currency', 'USD')
            ->assertJsonPath('data.features.0.label', 'Full-length tests')->assertJsonPath('data.features.0.sort_order', 0)
            ->assertJsonPath('data.features.1.sort_order', 1)->assertJsonPath('data.features.1.is_highlight', true);

        $log = $this->audit('package.created', $res->json('data.id'));
        $this->assertSame('Package', $log->subject_type);
        $this->assertSame($this->admin->id, $log->actor_id);
        $this->assertSame('ADMIN', $log->actor_role);
        $this->assertSame('Pro Pack 20', $log->after['name']);
        $this->assertSame('PLUS', $log->after['tier']);
        $this->assertNotNull($log->ip_address);
        $this->assertNull($log->before);
    }

    public function test_slug_is_unique_even_against_archived_packages_and_generated_with_suffix(): void
    {
        $first = $this->asAdmin()->postJson(self::URL, $this->validPackage())->assertCreated()->json('data.id');
        $this->asAdmin()->deleteJson(self::URL."/$first")->assertOk();

        $this->postJson(self::URL, $this->validPackage())->assertCreated()->assertJsonPath('data.slug', 'pro-pack-20-2');
        $this->postJson(self::URL, $this->validPackage(['slug' => 'pro-pack-20']))
            ->assertStatus(422)->assertJsonValidationErrors('slug');
        $this->postJson(self::URL, $this->validPackage(['slug' => 'Bad Slug!']))->assertStatus(422)->assertJsonValidationErrors('slug');
    }

    public function test_type_dependent_validation(): void
    {
        $this->asAdmin();
        $cases = [
            'monthly without validity' => [['validity_value' => null, 'validity_unit' => null], 'validity_value'],
            'monthly with year unit' => [['validity_value' => 1, 'validity_unit' => 'YEAR'], 'validity_unit'],
            'yearly with month unit' => [['type' => 'YEARLY', 'validity_value' => 1, 'validity_unit' => 'MONTH'], 'validity_unit'],
            'subscription with tests' => [['type' => 'YEARLY', 'tests_total' => 3, 'validity_value' => 1, 'validity_unit' => 'YEAR'], 'tests_total'],
            'unlimited with a tests_total' => [['unlimited_tests' => true, 'tests_total' => 5], 'tests_total'],
            'subscription quantity above 1' => [['max_quantity_per_order' => 3], 'max_quantity_per_order'],
            'validity value without unit' => [['validity_unit' => null], 'validity_value'],
            'active without price' => [['price_amount' => 0], 'price_amount'],
            'original price not above price' => [['original_price_amount' => 5900], 'original_price_amount'],
            'unknown type' => [['type' => 'LIFETIME'], 'type'],
            'negative price' => [['price_amount' => -1], 'price_amount'],
        ];
        foreach ($cases as $label => [$over, $field]) {
            $this->postJson(self::URL, $this->validPackage($over))->assertStatus(422)->assertJsonValidationErrors($field);
            $this->assertSame(0, Package::count(), $label);
        }
    }

    public function test_only_subscription_types_with_a_plus_or_premium_tier_can_be_created(): void
    {
        $this->asAdmin();
        // ADR-018: credit packs and hybrids are no longer sold.
        $this->postJson(self::URL, $this->validPackage(['type' => 'TEST_QUANTITY', 'tests_total' => 20, 'validity_value' => null, 'validity_unit' => null]))
            ->assertStatus(422)->assertJsonValidationErrors('type');
        $this->postJson(self::URL, $this->validPackage(['type' => 'HYBRID', 'tests_total' => 10]))->assertStatus(422)->assertJsonValidationErrors('type');
        // The tier is required and FREE is implicit, never sold.
        $this->postJson(self::URL, array_diff_key($this->validPackage(), ['tier' => 1]))->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->postJson(self::URL, $this->validPackage(['tier' => 'FREE']))->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->postJson(self::URL, $this->validPackage(['tier' => 'GOLD']))->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->postJson(self::URL, $this->validPackage(['tier' => null]))->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->assertSame(0, Package::count());
    }

    public function test_a_type_or_tier_update_is_validated_and_legacy_packages_stay_editable(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage())->assertCreated()->json('data.id');
        $this->patchJson(self::URL."/$id", ['type' => 'TEST_QUANTITY'])->assertStatus(422)->assertJsonValidationErrors('type');
        $this->patchJson(self::URL."/$id", ['tier' => 'FREE'])->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->patchJson(self::URL."/$id", ['tier' => 'PREMIUM'])->assertOk()->assertJsonPath('data.tier', 'PREMIUM');
        $this->getJson('/api/v1/packages/'.Package::find($id)->slug)->assertOk()->assertJsonPath('data.tier', 'PREMIUM');

        // A legacy credit pack (created before ADR-018) can still be deactivated or renamed.
        $legacy = $this->pkg(['name' => 'Legacy pack', 'tests_total' => 10, 'status' => 'ACTIVE']);
        $this->patchJson(self::URL."/{$legacy->id}", ['status' => 'INACTIVE', 'name' => 'Legacy pack (retired)'])->assertOk()
            ->assertJsonPath('data.type', 'TEST_QUANTITY')->assertJsonPath('data.tier', null);
        // ...but it can never get a tier: a credit pack with a tier would grant a plan with no end.
        $this->patchJson(self::URL."/{$legacy->id}", ['tier' => 'PREMIUM'])->assertStatus(422)->assertJsonValidationErrors('tier');
        // `trial_*` feature keys are reserved for legacy trial rows.
        $this->patchJson(self::URL."/$id", ['features' => [['label' => 'Trial', 'feature_key' => 'trial_listening']]])
            ->assertStatus(422)->assertJsonValidationErrors('features.0.feature_key');
        // A legacy subscription without a tier must get one on its next edit.
        $sub = $this->pkg(['name' => 'Legacy monthly', 'tier' => null], 'monthly');
        $this->patchJson(self::URL."/{$sub->id}", ['name' => 'Legacy monthly v2'])->assertStatus(422)->assertJsonValidationErrors('tier');
        $this->patchJson(self::URL."/{$sub->id}", ['tier' => 'PLUS'])->assertOk()->assertJsonPath('data.tier', 'PLUS');
    }

    public function test_valid_variants_per_type_are_accepted_and_subscription_is_normalized(): void
    {
        $this->asAdmin();
        $this->postJson(self::URL, $this->validPackage(['name' => 'Monthly', 'validity_value' => 3, 'unlimited_tests' => false]))
            ->assertCreated()->assertJsonPath('data.unlimited_tests', true)->assertJsonPath('data.tests_total', null)
            ->assertJsonPath('data.validity.unit', 'MONTH')->assertJsonPath('data.tier', 'PLUS');
        $this->postJson(self::URL, $this->validPackage(['name' => 'Yearly', 'type' => 'YEARLY', 'tier' => 'PREMIUM', 'validity_unit' => 'YEAR']))
            ->assertCreated()->assertJsonPath('data.tier', 'PREMIUM')->assertJsonPath('data.unlimited_tests', true);
        $this->postJson(self::URL, $this->validPackage(['name' => 'Draft free', 'status' => 'DRAFT', 'price_amount' => 0]))->assertCreated();
    }

    public function test_update_writes_before_after_and_validates_the_merged_state(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage())->json('data.id');

        $this->patchJson(self::URL."/$id", ['price_amount' => 4900, 'original_price_amount' => 5900, 'is_featured' => true, 'display_order' => 3])
            ->assertOk()->assertJsonPath('data.price.amount', 4900)->assertJsonPath('data.discount_percent', 17)
            ->assertJsonPath('data.is_featured', true);

        $log = $this->audit('package.updated', $id);
        $this->assertSame(5900, $log->before['price_amount']);
        $this->assertSame(4900, $log->after['price_amount']);
        $this->assertFalse($log->before['is_featured']);
        $this->assertTrue($log->after['is_featured']);

        // Switching type alone must re-validate the merged state (a yearly needs the YEAR unit).
        $this->patchJson(self::URL."/$id", ['type' => 'YEARLY'])->assertStatus(422)->assertJsonValidationErrors('validity_unit');
        $this->assertSame('MONTHLY', Package::find($id)->type->value);
        // Slug may be kept by the same package, but not stolen.
        $other = $this->postJson(self::URL, $this->validPackage(['name' => 'Other']))->json('data.id');
        $this->patchJson(self::URL."/$other", ['slug' => 'pro-pack-20'])->assertStatus(422)->assertJsonValidationErrors('slug');
        $this->patchJson(self::URL."/$id", ['slug' => 'pro-pack-20'])->assertOk();
    }

    public function test_features_are_synced_in_the_given_order(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage())->json('data.id');

        $res = $this->patchJson(self::URL."/$id", ['features' => [['label' => 'Third'], ['label' => 'First'], ['label' => 'Second']]])->assertOk();
        $this->assertSame(['Third', 'First', 'Second'], array_column($res->json('data.features'), 'label'));
        $this->assertSame([0, 1, 2], array_column($res->json('data.features'), 'sort_order'));
        $this->assertSame(3, Package::find($id)->features()->count());

        $this->patchJson(self::URL."/$id", ['name' => 'Renamed'])->assertOk()->assertJsonCount(3, 'data.features'); // untouched without the key
        $this->patchJson(self::URL."/$id", ['features' => []])->assertOk()->assertJsonCount(0, 'data.features');
        $this->patchJson(self::URL."/$id", ['features' => [['label' => '']]])->assertStatus(422);
    }

    public function test_archive_and_restore_control_public_visibility(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage())->json('data.id');
        $slug = Package::find($id)->slug;

        $this->getJson("/api/v1/packages/$slug")->assertOk();
        $this->deleteJson(self::URL."/$id")->assertOk()->assertJsonPath('data.archived_at', fn ($v) => $v !== null);
        $this->getJson("/api/v1/packages/$slug")->assertNotFound();
        $this->assertSame(1, Package::onlyTrashed()->count()); // soft delete: the row survives
        $this->audit('package.archived', $id);

        // Idempotent: no second audit row.
        $this->deleteJson(self::URL."/$id")->assertOk();
        $this->assertSame(1, AuditLog::where('action', 'package.archived')->count());

        $this->postJson(self::URL."/$id/restore")->assertOk()->assertJsonPath('data.archived_at', null);
        $this->getJson("/api/v1/packages/$slug")->assertOk();
        $this->audit('package.restored', $id);
        $this->getJson(self::URL.'/99999')->assertNotFound();
    }

    public function test_status_change_reflects_on_the_storefront_immediately(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage(['status' => 'DRAFT']))->json('data.id');
        $this->getJson('/api/v1/packages')->assertJsonCount(0, 'data');

        $this->patchJson(self::URL."/$id", ['status' => 'ACTIVE', 'is_featured' => true])->assertOk();
        $this->getJson('/api/v1/packages?featured=1')->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Pro Pack 20');

        $this->patchJson(self::URL."/$id", ['status' => 'INACTIVE'])->assertOk();
        $this->getJson('/api/v1/packages')->assertJsonCount(0, 'data');
    }

    public function test_editing_a_package_never_alters_past_orders(): void
    {
        $customer = $this->customer();
        $package = $this->pkg(['name' => 'Original Name', 'price_amount' => 5000, 'tests_total' => 10, 'status' => 'ACTIVE']);
        $order = $this->placeOrder($customer, [$package]);
        $this->pay($order);
        $item = $order->items()->firstOrFail();
        $snapshot = $item->only(['package_name', 'unit_price_amount', 'tests_total', 'line_total_amount', 'entitlement_plan']);

        $this->asAdmin()->patchJson(self::URL."/{$package->id}", ['name' => 'Totally New', 'price_amount' => 9900, 'tests_total' => 99])->assertOk();
        $this->deleteJson(self::URL."/{$package->id}")->assertOk(); // even archiving it

        $this->assertSame($snapshot, $item->fresh()->only(array_keys($snapshot)));
        $this->assertSame(10, $customer->entitlements()->firstOrFail()->tests_total);
        $this->actingAs($customer)->getJson('/api/v1/account/orders/'.$order->public_id)
            ->assertOk()->assertJsonPath('data.items.0.package_name', 'Original Name')
            ->assertJsonPath('data.items.0.unit_price.amount', 5000)->assertJsonPath('data.total.amount', 5000);
    }

    public function test_list_filters_search_archive_and_pagination(): void
    {
        $this->pkg(['name' => 'Alpha Quantity', 'slug' => 'alpha-q', 'display_order' => 2]);
        $this->pkg(['name' => 'Beta Monthly', 'slug' => 'beta-m', 'display_order' => 1], 'monthly');
        $this->pkg(['name' => 'Gamma Draft', 'slug' => 'gamma-d', 'display_order' => 3], 'draft');
        $gone = $this->pkg(['name' => 'Delta Gone', 'slug' => 'delta-g', 'display_order' => 4]);
        $gone->delete();
        $this->asAdmin();

        $this->getJson(self::URL)->assertOk()->assertJsonCount(3, 'data')->assertJsonPath('data.0.slug', 'beta-m')->assertJsonPath('meta.total', 3);
        $this->getJson(self::URL.'?status=DRAFT')->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'gamma-d');
        $this->getJson(self::URL.'?type=MONTHLY')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?q=alph')->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'alpha-q');
        $this->getJson(self::URL.'?archived=only')->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'delta-g');
        $this->getJson(self::URL.'?archived=with')->assertJsonCount(4, 'data');
        $this->getJson(self::URL.'?per_page=2&page=2')->assertJsonCount(1, 'data')->assertJsonPath('meta.last_page', 2);
        $this->getJson(self::URL.'?per_page=500')->assertStatus(422);
        $this->getJson(self::URL.'?status=NOPE')->assertStatus(422);
        $this->getJson(self::URL.'?sort=price_desc')->assertOk();
        $this->getJson(self::URL.'/'.$gone->id)->assertOk()->assertJsonPath('data.slug', 'delta-g'); // archived is still viewable
    }

    public function test_client_cannot_set_currency_or_unknown_columns(): void
    {
        $id = $this->asAdmin()->postJson(self::URL, $this->validPackage(['currency' => 'EUR', 'id' => 999, 'deleted_at' => now()->toDateTimeString()]))
            ->assertCreated()->assertJsonPath('data.price.currency', 'USD')->json('data.id');
        $this->assertNotSame(999, $id);
        $this->assertNull(Package::find($id)->deleted_at);
    }
}
