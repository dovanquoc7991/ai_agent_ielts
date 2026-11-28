<?php

namespace Tests\Feature\Api;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Package;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PackageIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_lists_only_active_non_archived_packages(): void
    {
        $active = Package::factory()->create(['slug' => 'a-active']);
        Package::factory()->draft()->create(['slug' => 'b-draft']);
        Package::factory()->inactive()->create(['slug' => 'c-inactive']);
        Package::factory()->create(['slug' => 'd-archived'])->delete();

        $res = $this->getJson('/api/v1/packages')->assertOk();

        $this->assertSame(['a-active'], collect($res->json('data'))->pluck('slug')->all());
        $res->assertJsonStructure([
            'data' => [['id', 'slug', 'name', 'short_description', 'type', 'price' => ['amount', 'currency'],
                'original_price', 'discount_percent', 'tests_total', 'unlimited_tests', 'validity', 'features']],
            'links', 'meta' => ['current_page', 'per_page', 'total'],
        ]);
        $this->assertSame($active->price_amount, $res->json('data.0.price.amount'));
        $this->assertArrayNotHasKey('description', $res->json('data.0'));
        $this->assertArrayNotHasKey('status', $res->json('data.0'));
    }

    public function test_filters_by_type_and_duration_and_tests_range(): void
    {
        Package::factory()->create(['slug' => 'p5', 'tests_total' => 5]);
        Package::factory()->create(['slug' => 'p20', 'tests_total' => 20]);
        Package::factory()->monthly(3)->create(['slug' => 'm3']);
        Package::factory()->yearly()->create(['slug' => 'y1']);

        $slugs = fn (string $qs) => collect($this->getJson('/api/v1/packages?'.$qs)->assertOk()->json('data'))->pluck('slug')->sort()->values()->all();

        $this->assertSame(['m3'], $slugs('type=MONTHLY'));
        $this->assertSame(['y1'], $slugs('validity_unit=YEAR'));
        $this->assertSame(['m3'], $slugs('validity_unit=MONTH&validity_value=3'));
        $this->assertSame(['p20'], $slugs('tests_min=10&tests_max=30'));
        $this->assertSame(['m3', 'y1'], $slugs('unlimited=1'));
    }

    public function test_sorts_by_price_and_popularity(): void
    {
        $cheap = Package::factory()->create(['slug' => 'cheap', 'price_amount' => 1000, 'display_order' => 3]);
        $mid = Package::factory()->create(['slug' => 'mid', 'price_amount' => 2000, 'display_order' => 1]);
        $pricey = Package::factory()->create(['slug' => 'pricey', 'price_amount' => 3000, 'display_order' => 2]);

        // 'pricey' has 2 paid orders, 'cheap' has 1 paid and 5 pending (pending must not count).
        foreach ([$pricey, $pricey, $cheap] as $p) {
            OrderItem::factory()->create(['package_id' => $p->id, 'order_id' => Order::factory()->paid()]);
        }
        foreach (range(1, 5) as $_) {
            OrderItem::factory()->create(['package_id' => $cheap->id, 'order_id' => Order::factory()]);
        }

        $order = fn (string $sort) => collect($this->getJson('/api/v1/packages?sort='.$sort)->assertOk()->json('data'))->pluck('slug')->all();

        $this->assertSame(['cheap', 'mid', 'pricey'], $order('price_asc'));
        $this->assertSame(['pricey', 'mid', 'cheap'], $order('price_desc'));
        $this->assertSame(['pricey', 'cheap', 'mid'], $order('popularity'));
        $this->assertSame(['mid', 'pricey', 'cheap'], $order('display_order'));
    }

    public function test_search_matches_name_and_escapes_wildcards(): void
    {
        Package::factory()->create(['slug' => 'one', 'name' => 'Alpha Pack']);
        Package::factory()->create(['slug' => 'two', 'name' => 'Beta Pack']);

        $this->assertSame(['one'], collect($this->getJson('/api/v1/packages?q=alpha')->json('data'))->pluck('slug')->all());
        $this->assertSame([], $this->getJson('/api/v1/packages?q=%25')->json('data'));
    }

    public function test_pagination_and_validation(): void
    {
        Package::factory()->count(5)->create();

        $this->getJson('/api/v1/packages?per_page=2')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('meta.total', 5);

        $this->getJson('/api/v1/packages?per_page=500')->assertStatus(422)
            ->assertJsonPath('code', 'validation_failed')->assertJsonStructure(['message', 'errors' => ['per_page'], 'request_id']);
        $this->getJson('/api/v1/packages?sort=price;drop')->assertStatus(422);
        $this->getJson('/api/v1/packages?type=BOGUS')->assertStatus(422);
        $this->getJson('/api/v1/packages?tests_min=10&tests_max=5')->assertStatus(422);
    }

    public function test_tests_min_and_max_are_independent_filters(): void
    {
        Package::factory()->create(['slug' => 'p5', 'tests_total' => 5]);
        Package::factory()->create(['slug' => 'p20', 'tests_total' => 20]);

        $slugs = fn (string $qs) => collect($this->getJson('/api/v1/packages?'.$qs)->assertOk()->json('data'))->pluck('slug')->sort()->values()->all();

        $this->assertSame(['p5'], $slugs('tests_max=10'));
        $this->assertSame(['p20'], $slugs('tests_min=10'));
        $this->assertSame(['p20'], $slugs('tests_min=10&tests_max=30'));
    }

    public function test_tests_max_below_tests_min_returns_error_envelope(): void
    {
        $this->getJson('/api/v1/packages?tests_min=10&tests_max=5')->assertStatus(422)
            ->assertJsonPath('code', 'validation_failed')
            ->assertJsonStructure(['message', 'errors' => ['tests_max'], 'request_id']);
    }

    public function test_discount_percent_is_derived(): void
    {
        Package::factory()->create(['price_amount' => 7500, 'original_price_amount' => 10000]);

        $this->getJson('/api/v1/packages')->assertJsonPath('data.0.discount_percent', 25)
            ->assertJsonPath('data.0.original_price.amount', 10000);
    }
}
