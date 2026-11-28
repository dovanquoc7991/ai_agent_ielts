<?php

namespace Tests\Feature\Commerce;

use App\Enums\PackageStatus;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\CouponCode;

class CartApiTest extends CommerceTestCase
{
    public function test_cart_requires_authentication(): void
    {
        foreach ([['getJson', '/api/v1/cart'], ['postJson', '/api/v1/cart/items'], ['deleteJson', '/api/v1/cart'],
            ['postJson', '/api/v1/cart/merge'], ['postJson', '/api/v1/cart/coupon']] as [$m, $url]) {
            $this->assertEnvelope($this->{$m}($url), 401, 'unauthenticated');
        }
    }

    public function test_empty_cart_shape(): void
    {
        $this->actingAs($this->customer())->getJson('/api/v1/cart')->assertOk()
            ->assertJsonPath('data.items', [])->assertJsonPath('data.total.amount', 0)
            ->assertJsonPath('data.requires_payment', false)->assertJsonPath('data.coupon', null)
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_add_update_remove_and_clear_with_server_totals(): void
    {
        $u = $this->customer();
        $a = $this->pkg(['price_amount' => 5900, 'original_price_amount' => 7900, 'max_quantity_per_order' => 5]);
        $m = $this->pkg(['price_amount' => 2900], 'monthly');

        $this->addToCart($u, $a, 2)->assertOk()->assertJsonPath('meta.result', 'added')
            ->assertJsonPath('data.items.0.quantity', 2)->assertJsonPath('data.items.0.max_quantity', 5)
            ->assertJsonPath('data.items.0.line_total.amount', 11800)->assertJsonPath('data.items.0.original_unit_price.amount', 7900);
        $res = $this->addToCart($u, $m)->assertOk();
        $res->assertJsonPath('data.subtotal.amount', 14700)->assertJsonPath('data.total.amount', 14700)
            ->assertJsonPath('data.item_count', 3)->assertJsonPath('data.currency', 'USD')->assertJsonPath('data.requires_payment', true);

        $itemId = $res->json('data.items.0.id');
        $this->patchJson("/api/v1/cart/items/{$itemId}", ['quantity' => 3])->assertOk()
            ->assertJsonPath('data.items.0.quantity', 3)->assertJsonPath('data.subtotal.amount', 17700 + 2900);
        $this->deleteJson("/api/v1/cart/items/{$itemId}")->assertOk()->assertJsonCount(1, 'data.items');
        $this->deleteJson('/api/v1/cart')->assertOk()->assertJsonPath('data.items', []);
        $this->assertSame(0, CartItem::count());
    }

    public function test_quantity_rules_per_decision_8(): void
    {
        $u = $this->customer();
        $quantity = $this->pkg(['max_quantity_per_order' => 5]);
        $monthly = $this->pkg(['max_quantity_per_order' => 9], 'monthly');   // type wins over a stray max value
        $hybrid = $this->pkg([], 'hybrid');                                  // default max 1
        $hybrid3 = $this->pkg(['max_quantity_per_order' => 3], 'hybrid');   // package max says otherwise

        // Over the maximum: clamped and reported, never an error.
        $this->addToCart($u, $quantity, 9)->assertOk()->assertJsonPath('data.items.0.quantity', 5)
            ->assertJsonPath('adjusted.0.requested', 9)->assertJsonPath('adjusted.0.applied', 5)->assertJsonPath('adjusted.0.max', 5);
        // Adding again increments up to the cap.
        $this->addToCart($u, $quantity, 1)->assertOk()->assertJsonPath('data.items.0.quantity', 5)->assertJsonPath('meta.result', 'updated');

        $this->addToCart($u, $monthly, 4)->assertOk()->assertJsonPath('data.items.1.quantity', 1)->assertJsonPath('data.items.1.max_quantity', 1);
        $this->addToCart($u, $monthly, 1)->assertOk()->assertJsonPath('meta.result', 'unchanged')->assertJsonPath('data.items.1.quantity', 1);

        $this->addToCart($u, $hybrid, 3)->assertOk()->assertJsonPath('data.items.2.quantity', 1);
        $this->addToCart($u, $hybrid3, 3)->assertOk()->assertJsonPath('data.items.3.quantity', 3);

        $itemId = $this->getJson('/api/v1/cart')->json('data.items.1.id');
        $this->patchJson("/api/v1/cart/items/{$itemId}", ['quantity' => 5])->assertOk()->assertJsonPath('data.items.1.quantity', 1);
        $this->patchJson("/api/v1/cart/items/{$itemId}", ['quantity' => 0])->assertStatus(422);
        $this->postJson('/api/v1/cart/items', ['package_id' => $quantity->id, 'quantity' => -2])->assertStatus(422);
    }

    public function test_only_active_public_priced_packages_can_be_added(): void
    {
        $u = $this->customer();
        foreach ([$this->pkg([], 'draft'), $this->pkg([], 'inactive'), $this->pkg(['price_amount' => 0])] as $p) {
            $this->addToCart($u, $p)->assertStatus(422)->assertJsonPath('reason', 'item_unavailable');
        }
        $archived = $this->pkg();
        $archived->delete();
        $this->addToCart($u, $archived)->assertStatus(422)->assertJsonPath('reason', 'item_unavailable');
        $this->postJson('/api/v1/cart/items', ['package_id' => 999999])->assertStatus(422)->assertJsonPath('reason', 'item_unavailable');
        $this->postJson('/api/v1/cart/items', [])->assertStatus(422);
        $this->assertSame(0, CartItem::count());

        // by slug works for active packages
        $ok = $this->pkg();
        $this->postJson('/api/v1/cart/items', ['slug' => $ok->slug])->assertOk()->assertJsonPath('data.items.0.package.id', $ok->id);
    }

    public function test_package_that_becomes_unavailable_is_flagged_and_excluded_from_totals(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 1000]);
        $q = $this->pkg(['price_amount' => 500]);
        $this->addToCart($u, $p);
        $this->addToCart($u, $q);
        $p->update(['status' => PackageStatus::INACTIVE]);

        $this->getJson('/api/v1/cart')->assertOk()
            ->assertJsonPath('data.items.0.available', false)->assertJsonPath('data.items.1.available', true)
            ->assertJsonPath('data.has_unavailable_items', true)->assertJsonPath('data.total.amount', 500);
    }

    public function test_client_supplied_prices_are_ignored(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 5900]);
        $this->actingAs($u)->postJson('/api/v1/cart/items', [
            'package_id' => $p->id, 'quantity' => 1, 'price' => 1, 'unit_price' => ['amount' => 1], 'total' => 1, 'price_amount' => 1,
        ])->assertOk()->assertJsonPath('data.items.0.unit_price.amount', 5900)->assertJsonPath('data.total.amount', 5900);
    }

    public function test_cart_is_owner_scoped_idor(): void
    {
        $alice = $this->customer();
        $bob = $this->customer();
        $p = $this->pkg();
        $itemId = $this->addToCart($alice, $p)->json('data.items.0.id');

        // Bob cannot touch Alice's item through any verb.
        $this->actingAs($bob)->patchJson("/api/v1/cart/items/{$itemId}", ['quantity' => 2])->assertStatus(404);
        $this->actingAs($bob)->deleteJson("/api/v1/cart/items/{$itemId}")->assertStatus(404);
        $this->assertEnvelope($this->actingAs($bob)->deleteJson("/api/v1/cart/items/{$itemId}"), 404, 'not_found');
        // ...and sees only his own (empty) cart.
        $this->getJson('/api/v1/cart')->assertJsonPath('data.items', []);
        $this->assertSame(1, CartItem::count());
        $this->assertSame(2, Cart::count());
    }

    public function test_coupon_apply_and_remove_totals_are_server_side(): void
    {
        $u = $this->customer();
        $p = $this->pkg(['price_amount' => 10000]);
        CouponCode::factory()->create(['code' => 'SAVE10', 'discount_value' => 10]);
        $this->addToCart($u, $p);

        $this->postJson('/api/v1/cart/coupon', ['code' => ' save10 ', 'discount' => 9999])->assertOk()
            ->assertJsonPath('data.coupon.code', 'SAVE10')->assertJsonPath('data.coupon.label', '10% off')
            ->assertJsonPath('data.discount.amount', 1000)->assertJsonPath('data.total.amount', 9000);
        $this->deleteJson('/api/v1/cart/coupon')->assertOk()->assertJsonPath('data.coupon', null)->assertJsonPath('data.total.amount', 10000);

        $this->postJson('/api/v1/cart/coupon', ['code' => 'NOPE'])->assertStatus(422)->assertJsonPath('reason', 'coupon_invalid')
            ->assertJsonPath('code', 'validation_failed')->assertJsonStructure(['errors' => ['code']]);
    }

    public function test_coupon_that_stops_being_valid_is_removed_once_with_a_reason(): void
    {
        $u = $this->customer();
        $this->addToCart($u, $this->pkg(['price_amount' => 10000]));
        $c = CouponCode::factory()->create(['code' => 'TEMP']);
        $this->postJson('/api/v1/cart/coupon', ['code' => 'TEMP'])->assertOk();

        $c->update(['is_active' => false]);
        $this->getJson('/api/v1/cart')->assertOk()->assertJsonPath('data.coupon', null)
            ->assertJsonPath('data.coupon_removed_reason', 'invalid')->assertJsonPath('data.total.amount', 10000);
        $this->getJson('/api/v1/cart')->assertJsonPath('data.coupon_removed_reason', null); // reported once
    }

    public function test_coupon_requires_a_non_empty_cart(): void
    {
        CouponCode::factory()->create(['code' => 'SAVE10']);
        $this->actingAs($this->customer())->postJson('/api/v1/cart/coupon', ['code' => 'SAVE10'])
            ->assertStatus(422)->assertJsonPath('reason', 'empty_cart');
    }

    public function test_merge_is_idempotent_clamped_and_reports_dropped_items(): void
    {
        $u = $this->customer();
        $qty = $this->pkg(['max_quantity_per_order' => 5]);
        $monthly = $this->pkg([], 'monthly');
        $draft = $this->pkg([], 'draft');
        $this->addToCart($u, $qty, 2); // server already has 2

        $payload = ['items' => [
            ['package_id' => $qty->id, 'quantity' => 4],
            ['slug' => $monthly->slug, 'quantity' => 3],
            ['package_id' => $draft->id, 'quantity' => 1],
            ['package_id' => 424242, 'quantity' => 1],
        ]];
        $first = $this->postJson('/api/v1/cart/merge', $payload)->assertOk();
        $first->assertJsonPath('data.items.0.quantity', 4)   // max(server 2, local 4)
            ->assertJsonPath('data.items.1.quantity', 1)     // subscription capped
            ->assertJsonCount(2, 'data.items')->assertJsonCount(2, 'dropped')
            ->assertJsonPath('adjusted.0.requested', 3)->assertJsonPath('adjusted.0.applied', 1);

        // Retry: identical result (no inflation).
        $this->postJson('/api/v1/cart/merge', $payload)->assertOk()
            ->assertJsonPath('data.items.0.quantity', 4)->assertJsonPath('data.item_count', 5);
        // Local lower than server never reduces; over the max clamps to min(max, ...).
        $this->postJson('/api/v1/cart/merge', ['items' => [['package_id' => $qty->id, 'quantity' => 99]]])
            ->assertOk()->assertJsonPath('data.items.0.quantity', 5)->assertJsonPath('adjusted.0.applied', 5);
        $this->postJson('/api/v1/cart/merge', ['items' => [['package_id' => $qty->id, 'quantity' => 1]]])
            ->assertOk()->assertJsonPath('data.items.0.quantity', 5);
    }

    public function test_merge_validates_input(): void
    {
        $this->actingAs($this->customer());
        $this->postJson('/api/v1/cart/merge', [])->assertStatus(422);
        $this->postJson('/api/v1/cart/merge', ['items' => [['quantity' => 1]]])->assertStatus(422);
        $this->postJson('/api/v1/cart/merge', ['items' => [['package_id' => 1, 'quantity' => 0]]])->assertStatus(422);
        $this->postJson('/api/v1/cart/merge', ['items' => []])->assertOk()->assertJsonPath('data.items', []);
    }

    public function test_cart_line_limit(): void
    {
        $u = $this->customer();
        foreach (range(1, 20) as $_) {
            $this->addToCart($u, $this->pkg())->assertOk();
        }
        $this->addToCart($u, $this->pkg())->assertStatus(422)->assertJsonPath('reason', 'cart_full');
    }
}
