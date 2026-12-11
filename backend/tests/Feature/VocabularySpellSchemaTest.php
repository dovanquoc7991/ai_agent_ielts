<?php

namespace Tests\Feature;

use App\Enums\SpellCategory;
use App\Enums\SpellMode;
use App\Enums\SpellSessionStatus;
use App\Models\SpellConfusion;
use App\Models\SpellConfusionStat;
use App\Models\SpellItem;
use App\Models\SpellLevel;
use App\Models\SpellPoolEntry;
use App\Models\SpellSession;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary Track VT-4 schema checks: Spelling and Numbers Lab tables. */
class VocabularySpellSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_exist(): void
    {
        $this->assertTrue(Schema::hasColumns('spell_pool_entries', ['id', 'public_id', 'category', 'value', 'locale_tags',
            'difficulty', 'spoken_hint', 'clip_refs', 'enabled', 'source', 'licence', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumns('spell_sessions', ['id', 'public_id', 'user_id', 'mode', 'category', 'level',
            'accent', 'seed', 'generator_version', 'item_count', 'status', 'correct_count', 'score_pct', 'started_at',
            'submitted_at', 'expires_at']));
        $this->assertTrue(Schema::hasColumns('spell_items', ['id', 'session_id', 'position', 'category', 'script',
            'answer_key', 'answer_given', 'is_correct', 'diff', 'error_tags', 'plays', 'response_ms']));
        $this->assertTrue(Schema::hasColumns('spell_confusions', ['id', 'user_id', 'session_item_id', 'kind', 'expected',
            'actual', 'category', 'occurred_at']));
        $this->assertTrue(Schema::hasColumns('spell_confusion_stats', ['user_id', 'kind', 'expected', 'actual', 'count', 'last_at']));
        $this->assertTrue(Schema::hasColumns('spell_levels', ['user_id', 'category', 'level', 'recent_pct', 'updated_at']));
        $this->assertFalse(Schema::hasColumn('spell_levels', 'created_at'));

        $confusions = collect(Schema::getColumns('spell_confusions'))->keyBy('name');
        $this->assertTrue($confusions['actual']['nullable']);
        $this->assertTrue($confusions['session_item_id']['nullable']);
        $items = collect(Schema::getColumns('spell_items'))->keyBy('name');
        foreach (['answer_given', 'is_correct', 'diff', 'error_tags', 'response_ms'] as $nullable) {
            $this->assertTrue($items[$nullable]['nullable'], "$nullable is nullable");
        }
        $this->assertFalse($items['answer_key']['nullable']);
    }

    public function test_indexes_primary_keys_and_foreign_keys(): void
    {
        $cols = fn (string $table, ?bool $unique = null) => collect(Schema::getIndexes($table))
            ->when($unique !== null, fn ($c) => $c->where('unique', $unique))->pluck('columns')->all();

        $this->assertContains(['public_id'], $cols('spell_pool_entries', true));
        $this->assertContains(['category', 'value'], $cols('spell_pool_entries', true));
        $this->assertContains(['category', 'enabled', 'difficulty'], $cols('spell_pool_entries'));
        $this->assertContains(['public_id'], $cols('spell_sessions', true));
        $this->assertContains(['user_id', 'started_at'], $cols('spell_sessions'));
        $this->assertContains(['status', 'expires_at'], $cols('spell_sessions'));
        $this->assertContains(['session_id', 'position'], $cols('spell_items', true));
        $this->assertContains(['user_id', 'occurred_at'], $cols('spell_confusions'));
        $this->assertContains(['user_id', 'kind', 'expected', 'actual'], $cols('spell_confusion_stats', true));
        $this->assertContains(['user_id', 'count'], $cols('spell_confusion_stats'));
        $this->assertContains(['user_id', 'category'], $cols('spell_levels', true));

        $fks = function (string $table) {
            $actual = [];
            foreach (Schema::getForeignKeys($table) as $fk) {
                $actual[$fk['columns'][0]] = [$fk['foreign_table'], strtolower($fk['on_delete'])];
            }
            ksort($actual);

            return $actual;
        };
        $this->assertSame([], Schema::getForeignKeys('spell_pool_entries'));
        $this->assertEquals(['user_id' => ['users', 'cascade']], $fks('spell_sessions'));
        $this->assertEquals(['session_id' => ['spell_sessions', 'cascade']], $fks('spell_items'));
        $this->assertEquals(['session_item_id' => ['spell_items', 'set null'], 'user_id' => ['users', 'cascade']], $fks('spell_confusions'));
        $this->assertEquals(['user_id' => ['users', 'cascade']], $fks('spell_confusion_stats'));
        $this->assertEquals(['user_id' => ['users', 'cascade']], $fks('spell_levels'));
    }

    public function test_pool_entry_and_session_models(): void
    {
        $entry = SpellPoolEntry::factory()->create(['category' => SpellCategory::STREET, 'value' => 'Elm Road'])->fresh();
        $this->assertSame(26, strlen($entry->public_id));
        $this->assertSame(SpellCategory::STREET, $entry->category);
        $this->assertSame(['en-GB'], $entry->locale_tags);
        $this->assertTrue($entry->enabled);
        $this->assertNull($entry->clip_refs);
        $this->assertRejected(fn () => SpellPoolEntry::factory()->create(['category' => SpellCategory::STREET, 'value' => 'Elm Road']));
        SpellPoolEntry::factory()->create(['category' => SpellCategory::TOWN, 'value' => 'Elm Road']);

        $session = SpellSession::factory()->submitted()->create(['mode' => SpellMode::SIMULATION])->fresh();
        $this->assertSame(26, strlen($session->public_id));
        $this->assertSame(SpellMode::SIMULATION, $session->mode);
        $this->assertSame(SpellSessionStatus::SUBMITTED, $session->status);
        $this->assertSame(80, $session->score_pct);

        $item = SpellItem::factory()->create(['session_id' => $session->id, 'position' => 1])->fresh();
        $this->assertSame('thompson', $item->answer_key['canonical']);
        $this->assertSame(0, $item->plays);
        $this->assertNull($item->is_correct);
        $this->assertSame($session->id, $item->session->id);
        $this->assertSame(1, $session->items()->count());
        $this->assertRejected(fn () => SpellItem::factory()->create(['session_id' => $session->id, 'position' => 1]));
        SpellItem::factory()->create(['session_id' => $session->id, 'position' => 2]);
    }

    public function test_confusion_log_stats_and_levels(): void
    {
        $user = User::factory()->create();
        $item = SpellItem::factory()->create();
        $confusion = SpellConfusion::factory()->create(['user_id' => $user->id, 'session_item_id' => $item->id, 'actual' => null])->fresh();
        $this->assertNull($confusion->actual);
        $this->assertSame($item->id, $confusion->item->id);

        DB::table('spell_items')->where('id', $item->id)->delete();
        $this->assertNull($confusion->fresh()->session_item_id);

        SpellConfusionStat::factory()->create(['user_id' => $user->id]);
        $this->assertRejected(fn () => SpellConfusionStat::factory()->create(['user_id' => $user->id]));
        SpellConfusionStat::factory()->create(['user_id' => $user->id, 'actual' => 'P']);
        $this->assertSame(2, SpellConfusionStat::count());

        SpellLevel::factory()->create(['user_id' => $user->id]);
        $this->assertRejected(fn () => SpellLevel::factory()->create(['user_id' => $user->id]));
        SpellLevel::factory()->create(['user_id' => $user->id, 'category' => SpellCategory::PHONE]);
        $this->assertNotNull(SpellLevel::first()->updated_at);
    }

    public function test_account_deletion_removes_learner_spelling_data_but_not_the_pool(): void
    {
        $user = User::factory()->create();
        $session = SpellSession::factory()->create(['user_id' => $user->id]);
        $item = SpellItem::factory()->create(['session_id' => $session->id]);
        SpellConfusion::factory()->create(['user_id' => $user->id, 'session_item_id' => $item->id]);
        SpellConfusionStat::factory()->create(['user_id' => $user->id]);
        SpellLevel::factory()->create(['user_id' => $user->id]);
        SpellPoolEntry::factory()->create();

        DB::table('users')->where('id', $user->id)->delete();

        foreach (['spell_sessions', 'spell_items', 'spell_confusions', 'spell_confusion_stats', 'spell_levels'] as $table) {
            $this->assertSame(0, DB::table($table)->count(), $table);
        }
        $this->assertSame(1, SpellPoolEntry::count());
    }

    private function assertRejected(callable $fn): void
    {
        try {
            $fn();
        } catch (QueryException) {
            $this->addToAssertionCount(1);

            return;
        }
        $this->fail('Expected the database to reject the statement.');
    }
}
