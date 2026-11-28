<?php

namespace Tests\Feature\Api;

use App\Models\Package;
use App\Models\PackageFeature;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PackageShowTest extends TestCase
{
    use RefreshDatabase;

    public function test_shows_detail_with_features_and_related(): void
    {
        $pkg = Package::factory()->create(['slug' => 'main', 'description' => 'Long text', 'usage_restrictions' => 'Personal']);
        PackageFeature::factory()->create(['package_id' => $pkg->id, 'label' => 'B', 'sort_order' => 2]);
        PackageFeature::factory()->create(['package_id' => $pkg->id, 'label' => 'A', 'sort_order' => 1]);
        Package::factory()->create(['slug' => 'sibling']);
        Package::factory()->draft()->create(['slug' => 'sibling-draft']);
        Package::factory()->monthly()->create(['slug' => 'other-type']);

        $res = $this->getJson('/api/v1/packages/main')->assertOk()
            ->assertJsonPath('data.slug', 'main')
            ->assertJsonPath('data.description', 'Long text')
            ->assertJsonPath('data.usage_restrictions', 'Personal');

        $this->assertSame(['A', 'B'], collect($res->json('data.features'))->pluck('label')->all());
        $this->assertSame(['sibling'], collect($res->json('related'))->pluck('slug')->all());
    }

    public function test_hidden_packages_return_404_envelope(): void
    {
        Package::factory()->draft()->create(['slug' => 'draft-one']);
        Package::factory()->inactive()->create(['slug' => 'inactive-one']);
        Package::factory()->create(['slug' => 'archived-one'])->delete();

        foreach (['draft-one', 'inactive-one', 'archived-one', 'missing'] as $slug) {
            $this->getJson('/api/v1/packages/'.$slug)->assertNotFound()
                ->assertJsonPath('code', 'not_found')
                ->assertJsonStructure(['message', 'code', 'request_id']);
        }
    }

    public function test_hidden_packages_not_in_related(): void
    {
        Package::factory()->create(['slug' => 'main']);
        Package::factory()->inactive()->create(['slug' => 'x']);
        Package::factory()->create(['slug' => 'y'])->delete();

        $this->assertSame([], $this->getJson('/api/v1/packages/main')->json('related'));
    }
}
