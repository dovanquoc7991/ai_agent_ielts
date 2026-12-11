<?php

namespace Tests\Feature\Vocabulary;

use App\Models\SpellConfusionStat;
use App\Models\SpellItem;
use App\Models\SpellPoolEntry;
use App\Models\SpellSession;
use App\Services\Spelling\Generators\EmailWebGenerator;
use App\Services\Spelling\Generators\WeakSpotGenerator;
use Carbon\CarbonImmutable;
use Database\Seeders\SpellPoolSeeder;
use Illuminate\Support\Facades\DB;

/** VT-5: adaptive WEAK_SPOTS practice, DATE_TIME and EMAIL_WEB categories, EMAIL_DOMAIN pool entries. */
class AdaptiveSpellingTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/spelling/sessions';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->seed(SpellPoolSeeder::class);
        $this->actingAs($this->learner);
        config(['vocabulary.plans.FREE.lab_sessions_per_day' => null]);
    }

    private function start(array $over = [])
    {
        return $this->postJson(self::URL, $over + ['category' => 'WEAK_SPOTS', 'level' => 3, 'accent' => 'en-GB', 'item_count' => 10]);
    }

    private function stat(string $kind, string $expected, ?string $actual, int $count): void
    {
        SpellConfusionStat::query()->create(['user_id' => $this->learner->id, 'kind' => $kind, 'expected' => $expected, 'actual' => $actual ?? '', 'count' => $count, 'last_at' => now()]);
    }

    public function test_repeated_b_v_errors_make_the_next_adaptive_session_contain_the_configured_share(): void
    {
        $this->stat('LETTER', 'B', 'V', 6);
        $this->stat('LETTER', 'D', 'T', 1);
        config(['vocabulary.lab.weak_pairs_used' => 1]);

        $res = $this->start()->assertCreated()->assertJsonPath('data.category', 'WEAK_SPOTS')->assertJsonCount(10, 'data.items');
        $share = (int) ceil(10 * config('vocabulary.lab.weak_share_pct') / 100);
        $this->assertGreaterThanOrEqual($share, $res->json('data.adaptive.weak_items'));
        $id = $res->json('data.id');
        $keys = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->get();
        $this->assertGreaterThanOrEqual($share, $keys->filter(fn ($i) => stripos($i->answer_key['canonical'], 'B') !== false)->count());
        // The key and the flag never reach the client.
        $this->assertStringNotContainsString('"weak"', $res->getContent());
        $this->assertStringNotContainsString('canonical', $res->getContent());
        // Items carry their own category.
        $this->assertSame($keys->pluck('answer_key.category')->all(), $keys->pluck('category')->map->value->all());
    }

    public function test_session_seed_reproduces_the_items(): void
    {
        $this->stat('LETTER', 'B', 'V', 4);
        $id = $this->start()->json('data.id');
        $session = SpellSession::query()->where('public_id', $id)->firstOrFail();
        $first = SpellItem::query()->where('session_id', $session->id)->orderBy('position')->pluck('answer_key')->map(fn ($k) => $k['canonical'])->all();

        $pairs = [['kind' => 'LETTER', 'expected' => 'B', 'actual' => 'V']];
        $again = (new WeakSpotGenerator($pairs))->generate(3, 'en-GB', $session->seed, 10, $this->poolsFromDb());
        $this->assertSame($first, array_map(fn ($i) => $i['answer_key']['canonical'], $again));
    }

    /** @return array<string, list<array<string, mixed>>> */
    private function poolsFromDb(): array
    {
        $pools = [];
        foreach (SpellPoolEntry::query()->where('enabled', true)->orderBy('id')->get() as $e) {
            $pools[$e->category->value][] = ['value' => $e->value, 'difficulty' => $e->difficulty, 'locale_tags' => $e->locale_tags ?? [], 'spoken_hint' => $e->spoken_hint];
        }

        return $pools;
    }

    public function test_no_confusion_data_falls_back_to_ordinary_items(): void
    {
        $this->start()->assertCreated()->assertJsonPath('data.adaptive.weak_items', 0)->assertJsonCount(10, 'data.items');
    }

    public function test_finishing_an_adaptive_session_keeps_levels_per_item_category_untouched_and_pays_xp(): void
    {
        $this->stat('LETTER', 'B', 'V', 3);
        $res = $this->start(['item_count' => 5]);
        $id = $res->json('data.id');
        foreach (range(1, 5) as $p) {
            $key = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', $p)->firstOrFail()->answer_key;
            $this->postJson(self::URL."/$id/answer", ['position' => $p, 'answer' => $key['canonical']])->assertOk();
        }
        $this->postJson(self::URL."/$id/finish")->assertOk()->assertJsonPath('data.correct_count', 5)->assertJsonPath('data.xp_awarded', 15);
        $this->assertSame(0, DB::table('spell_levels')->where('user_id', $this->learner->id)->count());
    }

    public function test_weak_spots_endpoint_suggests_practice_parameters(): void
    {
        $this->getJson('/api/v1/vocabulary/spelling/weak-spots')->assertOk()->assertJsonPath('data.suggested.category', 'ALPHABET')
            ->assertJsonPath('data.suggested.adaptive', false)->assertJsonPath('data.suggested.level', 1);

        $this->stat('LETTER', 'B', 'V', 6);
        DB::table('spell_levels')->insert([['user_id' => $this->learner->id, 'category' => 'PHONE', 'level' => 3, 'recent_pct' => 60, 'updated_at' => now()],
            ['user_id' => $this->learner->id, 'category' => 'NAME', 'level' => 2, 'recent_pct' => 60, 'updated_at' => now()]]);
        $this->getJson('/api/v1/vocabulary/spelling/weak-spots')->assertOk()->assertJsonPath('data.suggested.category', 'WEAK_SPOTS')
            ->assertJsonPath('data.suggested.adaptive', true)->assertJsonPath('data.suggested.level', 3)->assertJsonPath('data.suggested.accent', 'en-GB')
            ->assertJsonPath('data.suggested.item_count', 10);
    }

    public function test_date_time_and_email_web_sessions_run_end_to_end(): void
    {
        foreach (['DATE_TIME', 'EMAIL_WEB'] as $category) {
            foreach ([1, 3, 5] as $level) {
                foreach (['en-GB', 'en-US'] as $accent) {
                    $res = $this->postJson(self::URL, ['category' => $category, 'level' => $level, 'accent' => $accent, 'item_count' => 5])->assertCreated()
                        ->assertJsonPath('data.items.0.input_hint', 'text');
                    $this->assertNotEmpty($res->json('data.items.0.utterances'));
                }
            }
        }
        $id = $this->postJson(self::URL, ['category' => 'EMAIL_WEB', 'level' => 2, 'accent' => 'en-GB', 'item_count' => 5])->json('data.id');
        $key = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', 1)->firstOrFail()->answer_key;
        $this->postJson(self::URL."/$id/answer", ['position' => 1, 'answer' => strtoupper($key['canonical'])])->assertOk()->assertJsonPath('data.correct', true);
        $this->postJson(self::URL, ['category' => 'FILLER_PHRASE', 'level' => 1, 'accent' => 'en-GB'])->assertStatus(422);
    }

    public function test_email_domain_pool_is_seeded_with_reserved_hosts_only_and_admin_cannot_add_a_real_one(): void
    {
        $hosts = SpellPoolEntry::query()->where('category', 'EMAIL_DOMAIN')->pluck('value');
        $this->assertGreaterThanOrEqual(5, $hosts->count());
        foreach ($hosts as $h) {
            $this->assertTrue(EmailWebGenerator::isReservedHost($h), $h);
        }
        $this->actingAs($this->admin);
        $body = ['category' => 'EMAIL_DOMAIN', 'locale_tags' => ['en-GB'], 'difficulty' => 2, 'source' => 'Project original', 'licence' => 'Project original'];
        $this->postJson('/api/v1/admin/vocabulary/spell-pool', $body + ['value' => 'gmail.com'])->assertStatus(422)->assertJsonValidationErrors('value');
        $this->postJson('/api/v1/admin/vocabulary/spell-pool', $body + ['value' => 'office.example.org'])->assertCreated();
    }
}
