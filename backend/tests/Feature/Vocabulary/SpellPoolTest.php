<?php

namespace Tests\Feature\Vocabulary;

use App\Models\SpellItem;
use App\Models\SpellPoolEntry;
use App\Services\Spelling\Generators\PhoneGenerator;
use Database\Seeders\SpellPoolSeeder;

/** VT-4 pool: seeder (idempotent, original content, reserved phone ranges) and the admin endpoints. */
class SpellPoolTest extends VocabularyTestCase
{
    private const POOL = '/api/v1/admin/vocabulary/spell-pool';

    private function body(array $over = []): array
    {
        return $over + ['category' => 'TOWN', 'value' => 'Ashmere', 'locale_tags' => ['en-GB', 'en-AU'], 'difficulty' => 2, 'source' => 'Project original', 'licence' => 'Project original'];
    }

    public function test_seeder_is_idempotent_and_keeps_admin_edits(): void
    {
        $this->seed(SpellPoolSeeder::class);
        $count = SpellPoolEntry::query()->count();
        $by = fn (string $c) => SpellPoolEntry::query()->where('category', $c)->count();
        $this->assertGreaterThanOrEqual(80, SpellPoolEntry::query()->where('category', 'NAME')->whereJsonContains('locale_tags', 'first')->count());
        $this->assertGreaterThanOrEqual(80, SpellPoolEntry::query()->where('category', 'NAME')->whereJsonContains('locale_tags', 'surname')->count());
        $this->assertSame(40, $by('STREET'));
        $this->assertSame(30, $by('TOWN'));
        $this->assertSame(9, $by('POSTCODE_PATTERN'));
        $this->assertGreaterThanOrEqual(15, $by('PHONE_FORMAT'));
        $this->assertSame('Project original (draft)', SpellPoolEntry::query()->first()->source);
        $this->assertSame('Project original', SpellPoolEntry::query()->first()->licence);

        SpellPoolEntry::query()->where('value', 'Clark')->update(['enabled' => false, 'difficulty' => 5]);
        $this->seed(SpellPoolSeeder::class);
        $this->assertSame($count, SpellPoolEntry::query()->count());
        $clark = SpellPoolEntry::query()->where('value', 'Clark')->first();
        $this->assertFalse($clark->enabled);
        $this->assertSame(5, $clark->difficulty);
    }

    public function test_seeded_phone_formats_are_all_reserved_and_not_in_database_seeder(): void
    {
        $this->seed(SpellPoolSeeder::class);
        foreach (SpellPoolEntry::query()->where('category', 'PHONE_FORMAT')->get() as $e) {
            $this->assertTrue(PhoneGenerator::formatIsReserved($e->value), $e->value);
        }
        $this->assertStringNotContainsString('SpellPoolSeeder', file_get_contents(database_path('seeders/DatabaseSeeder.php')));
    }

    public function test_guest_and_learner_are_refused(): void
    {
        $id = str_repeat('A', 26);
        foreach ([['get', ''], ['post', ''], ['patch', "/$id"], ['put', "/$id"]] as [$m, $p]) {
            $this->{$m.'Json'}(self::POOL.$p, [])->assertStatus(401);
        }
        $this->actingAs($this->learner);
        foreach ([['get', ''], ['post', ''], ['patch', "/$id"], ['put', "/$id"]] as [$m, $p]) {
            $this->{$m.'Json'}(self::POOL.$p, [])->assertStatus(403);
        }
    }

    public function test_admin_creates_lists_filters_and_audits(): void
    {
        $this->actingAs($this->admin);
        $res = $this->postJson(self::POOL, $this->body())->assertCreated()->assertJsonPath('data.value', 'Ashmere')->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.category', 'TOWN');
        $entry = SpellPoolEntry::query()->firstOrFail();
        $this->assertSame($entry->public_id, $res->json('data.id'));
        $this->assertSame($entry->id, $this->audit('spell_pool.created')->subject_id);

        $this->postJson(self::POOL, $this->body(['category' => 'STREET', 'value' => 'Larch Road']))->assertCreated();
        $this->getJson(self::POOL)->assertOk()->assertJsonCount(2, 'data');
        $this->getJson(self::POOL.'?category=STREET')->assertJsonCount(1, 'data')->assertJsonPath('data.0.value', 'Larch Road');
        $this->getJson(self::POOL.'?q=ashm')->assertJsonCount(1, 'data');
        $this->getJson(self::POOL.'?enabled=0')->assertJsonCount(0, 'data');
        $this->getJson(self::POOL.'?category=ALPHABET')->assertStatus(422);
    }

    public function test_admin_updates_and_disables_with_audit_and_disabled_entries_are_not_used(): void
    {
        $this->actingAs($this->admin);
        $entry = SpellPoolEntry::factory()->create(['category' => 'TOWN', 'value' => 'Oldtown', 'difficulty' => 1, 'locale_tags' => ['en-GB']]);

        $this->patchJson(self::POOL."/{$entry->public_id}", ['enabled' => false, 'difficulty' => 3])->assertOk()->assertJsonPath('data.enabled', false)
            ->assertJsonPath('data.difficulty', 3)->assertJsonPath('data.value', 'Oldtown');
        $log = $this->audit('spell_pool.updated');
        $this->assertTrue($log->before['enabled']);
        $this->assertFalse($log->after['enabled']);

        // A disabled entry never reaches a session.
        $this->seed(SpellPoolSeeder::class);
        SpellPoolEntry::query()->where('category', 'STREET')->update(['enabled' => false]);
        $this->actingAs($this->learner);
        $this->postJson('/api/v1/vocabulary/spelling/sessions', ['category' => 'ADDRESS', 'level' => 1, 'accent' => 'en-GB', 'item_count' => 10])->assertCreated()
            ->assertJsonCount(10, 'data.items');
        $this->assertSame(0, SpellItem::query()->where('answer_key->field', 'street')->count());

        $this->actingAs($this->admin);
        $this->putJson(self::POOL.'/'.str_repeat('Z', 26), ['difficulty' => 2])->assertNotFound();
    }

    public function test_validation(): void
    {
        $this->actingAs($this->admin);
        $this->postJson(self::POOL, [])->assertStatus(422)->assertJsonValidationErrors(['category', 'value', 'locale_tags', 'difficulty', 'source', 'licence']);
        foreach ([
            ['category' => 'ALPHABET'], ['category' => 'EMAIL_DOMAIN'], ['value' => 'Bad1Name'], ['value' => str_repeat('a', 121)], ['difficulty' => 0], ['difficulty' => 6],
            ['locale_tags' => []], ['locale_tags' => ['fr-FR']], ['locale_tags' => ['en-GB', 'en-GB']], ['licence' => str_repeat('x', 81)], ['source' => ''],
        ] as $bad) {
            $this->postJson(self::POOL, $this->body($bad))->assertStatus(422);
        }
        // NAME needs exactly one of first/surname.
        $this->postJson(self::POOL, $this->body(['category' => 'NAME', 'value' => 'Zed', 'locale_tags' => ['en-GB']]))->assertStatus(422)->assertJsonValidationErrors(['locale_tags']);
        $this->postJson(self::POOL, $this->body(['category' => 'NAME', 'value' => 'Zed', 'locale_tags' => ['en-GB', 'first', 'surname']]))->assertStatus(422);
        $this->postJson(self::POOL, $this->body(['category' => 'NAME', 'value' => 'Zed', 'locale_tags' => ['en-GB', 'first']]))->assertCreated();
        // Phone formats must stay in reserved ranges; postcode patterns use A and 9 only.
        $this->postJson(self::POOL, $this->body(['category' => 'PHONE_FORMAT', 'value' => '0412 345 678', 'locale_tags' => ['en-AU']]))->assertStatus(422)->assertJsonValidationErrors(['value']);
        $this->postJson(self::POOL, $this->body(['category' => 'PHONE_FORMAT', 'value' => '07700 900###', 'locale_tags' => ['en-GB']]))->assertCreated();
        $this->postJson(self::POOL, $this->body(['category' => 'POSTCODE_PATTERN', 'value' => 'AA9 9AA', 'locale_tags' => ['en-GB']]))->assertCreated();
        $this->postJson(self::POOL, $this->body(['category' => 'POSTCODE_PATTERN', 'value' => 'ZZ9', 'locale_tags' => ['en-GB']]))->assertStatus(422);
        // Duplicate (category, value).
        $this->postJson(self::POOL, $this->body(['category' => 'NAME', 'value' => 'Zed', 'locale_tags' => ['en-GB', 'surname']]))->assertStatus(422)->assertJsonValidationErrors(['value']);
        // Markup is stripped, not stored.
        $this->postJson(self::POOL, $this->body(['value' => '<b>Cleanville</b>']))->assertCreated()->assertJsonPath('data.value', 'Cleanville');
        $this->assertSame(0, SpellPoolEntry::query()->where('value', 'like', '%<%')->count());
    }

    public function test_update_keeps_the_entry_unique_but_allows_saving_itself(): void
    {
        $this->actingAs($this->admin);
        $a = SpellPoolEntry::factory()->create(['category' => 'TOWN', 'value' => 'Alpha', 'locale_tags' => ['en-GB']]);
        SpellPoolEntry::factory()->create(['category' => 'TOWN', 'value' => 'Beta', 'locale_tags' => ['en-GB']]);
        $this->patchJson(self::POOL."/{$a->public_id}", ['value' => 'Alpha', 'difficulty' => 4])->assertOk();
        $this->patchJson(self::POOL."/{$a->public_id}", ['value' => 'Beta'])->assertStatus(422);
    }
}
