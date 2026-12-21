<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\IeltsVocabLevel;
use App\Enums\PackStatus;
use App\Enums\VocabDeckStatus;
use App\Models\VocabDeck;
use App\Models\VocabDeckStep;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use Database\Seeders\VocabularyPackSeeder;
use Database\Seeders\VocabularySeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary types, packs and stations: schema, the data migration and the pack skeleton seeder. */
class VocabularyPackSchemaTest extends TestCase
{
    use RefreshDatabase;

    private function backfill(): void
    {
        (require database_path('migrations/2026_12_31_100100_backfill_vocab_groups_and_ielts_packs.php'))->up();
    }

    public function test_columns_and_enum(): void
    {
        $this->assertTrue(Schema::hasColumns('vocab_groups', ['slug', 'name_en', 'name_vi', 'lead_en', 'lead_vi', 'art', 'visible', 'position', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumns('vocab_packs', ['public_id', 'group_id', 'slug', 'name_en', 'name_vi', 'description_en', 'description_vi',
            'difficulty', 'range_label', 'target_words', 'art', 'status', 'position', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumns('vocab_decks', ['pack_id', 'title_vi']));
        $this->assertSame(['DRAFT', 'PUBLISHED', 'ARCHIVED'], array_column(PackStatus::cases(), 'value'));
        $this->assertSame('varchar', Schema::getColumnType('vocab_packs', 'status'), 'stored as a string, not a DB enum');
    }

    public function test_foreign_keys_and_uniques(): void
    {
        $fks = collect(Schema::getForeignKeys('vocab_decks'))->firstWhere('columns', ['pack_id']);
        $this->assertSame('vocab_packs', $fks['foreign_table']);
        $this->assertSame('restrict', $fks['on_delete']);
        $this->assertSame('vocab_groups', collect(Schema::getForeignKeys('vocab_packs'))->firstWhere('columns', ['group_id'])['foreign_table']);

        $pack = VocabPack::factory()->create();
        $topic = VocabTopic::factory()->create();
        VocabDeck::factory()->create(['pack_id' => $pack->id, 'topic_id' => $topic->id]);
        try {
            VocabDeck::factory()->create(['pack_id' => $pack->id, 'topic_id' => $topic->id]);
            $this->fail('unique(pack_id, topic_id) not enforced');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
        // Learner decks (no pack) and the same topic in another pack are fine.
        VocabDeck::factory()->count(2)->create(['topic_id' => $topic->id]);
        VocabDeck::factory()->create(['pack_id' => VocabPack::factory()->create()->id, 'topic_id' => $topic->id]);

        $this->expectException(QueryException::class);
        VocabPack::factory()->create(['group_id' => $pack->group_id, 'slug' => $pack->slug]);
    }

    public function test_pack_slug_is_unique_per_group_only_and_group_with_packs_cannot_be_deleted(): void
    {
        $pack = VocabPack::factory()->create(['slug' => 'same']);
        VocabPack::factory()->create(['slug' => 'same']);
        $this->assertSame(PackStatus::DRAFT, $pack->fresh()->status);
        $this->assertSame($pack->group_id, $pack->group->id);
        $this->expectException(QueryException::class);
        $pack->group->delete();
    }

    public function test_the_migration_creates_types_and_three_published_ielts_packs(): void
    {
        $this->assertSame(['ielts', 'toeic', 'conversation'], VocabGroup::query()->orderBy('position')->pluck('slug')->all());
        $packs = VocabGroup::query()->where('slug', 'ielts')->firstOrFail()->packs;
        $this->assertSame(['basic', 'fundamental', 'advanced'], $packs->pluck('slug')->all());
        $this->assertSame(['3.0-4.5', '5.0-6.0', '6.5-8.0'], $packs->pluck('range_label')->all());
        $this->assertSame([PackStatus::PUBLISHED], $packs->pluck('status')->unique()->values()->all());
        $this->assertSame(0, VocabGroup::query()->whereIn('slug', ['toeic', 'conversation'])->withCount('packs')->get()->sum('packs_count'));
    }

    public function test_backfill_sets_pack_by_level_keeps_every_row_and_is_idempotent(): void
    {
        $topic = VocabTopic::factory()->create();
        $ids = [];
        foreach (['BASIC', 'FUNDAMENTAL', 'ADVANCED', null] as $level) {
            $t = VocabTopic::factory()->create();
            $ids[$level ?? 'NULL'] = VocabDeck::factory()->create(['topic_id' => $t->id, 'ielts_level' => $level, 'status' => VocabDeckStatus::PUBLISHED])->id;
        }
        $learner = VocabDeck::factory()->ownedBy()->create(['topic_id' => $topic->id, 'ielts_level' => 'BASIC']);
        $step = VocabDeckStep::query()->create(['user_id' => $learner->owner_user_id, 'deck_id' => $ids['BASIC'], 'kind' => 'SESSION', 'number' => 1,
            'best_correct' => 5, 'total' => 10, 'completed_at' => now()]);

        $counts = fn () => [DB::table('vocab_decks')->count(), DB::table('vocab_deck_steps')->count(), DB::table('user_words')->count(),
            DB::table('vocab_topics')->count(), DB::table('vocab_groups')->count(), DB::table('vocab_packs')->count()];
        $before = $counts();

        $this->backfill();
        $this->backfill();

        $this->assertSame($before, $counts());
        $pack = fn (string $slug) => VocabPack::query()->where('slug', $slug)->whereHas('group', fn ($q) => $q->where('slug', 'ielts'))->value('id');
        $this->assertSame($pack('basic'), VocabDeck::query()->find($ids['BASIC'])->pack_id);
        $this->assertSame($pack('fundamental'), VocabDeck::query()->find($ids['FUNDAMENTAL'])->pack_id);
        $this->assertSame($pack('fundamental'), VocabDeck::query()->find($ids['NULL'])->pack_id);
        $this->assertSame($pack('advanced'), VocabDeck::query()->find($ids['ADVANCED'])->pack_id);
        $this->assertNull($learner->fresh()->pack_id);
        $this->assertSame(1, $step->fresh()->number);
        $this->assertSame($ids['BASIC'], $step->fresh()->deck_id);
    }

    public function test_new_ielts_decks_get_their_pack(): void
    {
        $this->seed(VocabularySeeder::class);
        $this->assertSame(300, VocabDeck::query()->whereNotNull('pack_id')->count());
        foreach (IeltsVocabLevel::cases() as $level) {
            $this->assertSame(100, VocabDeck::query()->where('ielts_level', $level->value)->whereHas('pack', fn ($q) => $q->where('slug', strtolower($level->value)))->count());
        }
    }

    public function test_pack_seeder_lays_out_empty_draft_stations_and_is_idempotent(): void
    {
        $this->seed(VocabularyPackSeeder::class);
        $snapshot = fn () => [VocabTopic::query()->count(), VocabPack::query()->count(), VocabDeck::query()->count(), DB::table('vocab_deck_words')->count(), DB::table('vocab_words')->count()];
        $first = $snapshot();
        $this->seed(VocabularyPackSeeder::class);

        $this->assertSame($first, $snapshot());
        // 30 + 30 topics, 3 IELTS + 6 Conversation + 3 TOEIC packs, 90 + 60 stations, no words.
        $this->assertSame([60, 12, 150, 0, 0], $first);
        $this->assertSame([PackStatus::DRAFT], VocabPack::query()->whereHas('group', fn ($q) => $q->where('slug', '!=', 'ielts'))->get()->pluck('status')->unique()->values()->all());
        $this->assertSame([VocabDeckStatus::DRAFT], VocabDeck::query()->whereNotNull('pack_id')->get()->pluck('status')->unique()->values()->all());
        $this->assertSame([5, 8, 12, 15, 20, 30], VocabPack::query()->whereHas('group', fn ($q) => $q->where('slug', 'conversation'))->orderBy('position')->withCount('decks')->get()->pluck('decks_count')->all());
        $this->assertSame([10, 20, 30], VocabPack::query()->whereHas('group', fn ($q) => $q->where('slug', 'toeic'))->orderBy('position')->withCount('decks')->get()->pluck('decks_count')->all());
        $this->assertSame(0, VocabDeck::query()->whereNotNull('pack_id')->whereNotNull('owner_user_id')->count());
    }
}
