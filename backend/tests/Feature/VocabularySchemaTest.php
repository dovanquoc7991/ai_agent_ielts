<?php

namespace Tests\Feature;

use App\Enums\UserWordState;
use App\Models\User;
use App\Models\UserLearningSetting;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabSense;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary Track VT-1 schema checks: word bank, user words, decks and learning settings only. */
class VocabularySchemaTest extends TestCase
{
    use RefreshDatabase;

    private const TABLES = [
        'vocab_words', 'vocab_senses', 'vocab_topics', 'vocab_word_topic', 'vocab_decks', 'vocab_deck_words',
        'user_words', 'user_learning_settings',
    ];

    public function test_tables_and_key_columns_exist(): void
    {
        foreach (self::TABLES as $table) {
            $this->assertTrue(Schema::hasTable($table), "missing table $table");
        }

        $this->assertTrue(Schema::hasColumns('vocab_words', ['public_id', 'headword', 'headword_key', 'pos', 'ipa_uk',
            'ipa_us', 'cefr', 'band_min', 'band_max', 'frequency_rank', 'word_family', 'usage_note_en', 'usage_note_vi',
            'audio_uk_asset_id', 'audio_us_asset_id', 'status', 'source', 'licence', 'reviewed_by', 'reviewed_at',
            'created_by']));
        $this->assertFalse(Schema::hasColumn('vocab_words', 'deleted_at'), 'ARCHIVED is the removal state');
        $this->assertTrue(Schema::hasColumns('vocab_senses', ['word_id', 'position', 'definition_en', 'meaning_vi',
            'example_en', 'example_vi', 'collocations', 'synonyms', 'antonyms']));
        $this->assertTrue(Schema::hasColumns('vocab_topics', ['slug', 'name_en', 'name_vi', 'position']));
        $this->assertTrue(Schema::hasColumns('vocab_decks', ['public_id', 'owner_user_id', 'title', 'description',
            'topic_id', 'level', 'status', 'position', 'deleted_at']));
        $this->assertTrue(Schema::hasColumns('vocab_deck_words', ['deck_id', 'word_id', 'user_word_id', 'position']));
        $this->assertTrue(Schema::hasColumns('user_words', ['public_id', 'user_id', 'word_id', 'term', 'term_key', 'pos',
            'meaning', 'example', 'note', 'source', 'source_ref', 'context_sentence', 'state', 'box', 'due_on', 'reps',
            'lapses', 'consecutive_correct', 'last_failed_on', 'last_reviewed_at', 'leech', 'suspended',
            'times_correct', 'times_wrong', 'deleted_at']));
        $this->assertTrue(Schema::hasColumns('user_learning_settings', ['user_id', 'daily_new_cards', 'accent',
            'show_vi', 'sound', 'speech_rate']));
    }

    public function test_later_vocabulary_track_tables_are_not_created(): void
    {
        foreach (['spell_sessions', 'user_badges', 'user_quests'] as $table) {
            $this->assertFalse(Schema::hasTable($table), "$table belongs to a later phase");
        }
    }

    public function test_pos_of_user_words_is_not_nullable_and_defaults_to_empty(): void
    {
        $column = collect(Schema::getColumns('user_words'))->firstWhere('name', 'pos');
        $this->assertFalse($column['nullable']);

        $word = UserWord::factory()->create();
        $this->assertSame('', $word->fresh()->pos);
    }

    public function test_foreign_keys_and_delete_actions(): void
    {
        $expected = [
            'vocab_words' => ['audio_uk_asset_id' => ['media_assets', 'restrict'], 'audio_us_asset_id' => ['media_assets', 'restrict'],
                'reviewed_by' => ['users', 'set null'], 'created_by' => ['users', 'set null']],
            'vocab_senses' => ['word_id' => ['vocab_words', 'cascade']],
            'vocab_word_topic' => ['topic_id' => ['vocab_topics', 'cascade'], 'word_id' => ['vocab_words', 'cascade']],
            'vocab_decks' => ['owner_user_id' => ['users', 'cascade'], 'topic_id' => ['vocab_topics', 'set null']],
            'vocab_deck_words' => ['deck_id' => ['vocab_decks', 'cascade'], 'word_id' => ['vocab_words', 'cascade'],
                'user_word_id' => ['user_words', 'cascade']],
            'user_words' => ['user_id' => ['users', 'cascade'], 'word_id' => ['vocab_words', 'restrict']],
            'user_learning_settings' => ['user_id' => ['users', 'cascade']],
        ];

        foreach ($expected as $table => $columns) {
            $actual = [];
            foreach (Schema::getForeignKeys($table) as $fk) {
                $actual[$fk['columns'][0]] = [$fk['foreign_table'], strtolower($fk['on_delete'])];
            }
            ksort($actual);
            ksort($columns);
            $this->assertEquals($columns, $actual, "foreign keys of $table");
        }
    }

    public function test_unique_and_secondary_indexes_are_declared(): void
    {
        $unique = [
            'vocab_words' => [['public_id'], ['headword_key', 'pos']],
            'vocab_topics' => [['slug']],
            'vocab_decks' => [['public_id']],
            'vocab_deck_words' => [['deck_id', 'word_id'], ['deck_id', 'user_word_id']],
            'user_words' => [['public_id'], ['user_id', 'term_key', 'pos']],
        ];
        foreach ($unique as $table => $sets) {
            $actual = collect(Schema::getIndexes($table))->where('unique', true)->where('primary', false)
                ->map(fn ($i) => $i['columns'])->all();
            foreach ($sets as $columns) {
                $this->assertContains($columns, $actual, 'unique('.implode(',', $columns).") on $table");
            }
        }

        $plain = [
            'vocab_words' => [['status', 'headword_key'], ['cefr', 'status']],
            'vocab_senses' => [['word_id', 'position']],
            'vocab_decks' => [['owner_user_id', 'status'], ['status', 'topic_id']],
            'user_words' => [['user_id', 'suspended', 'due_on'], ['user_id', 'state'], ['user_id', 'leech'], ['word_id']],
            'vocab_word_topic' => [['word_id']],
        ];
        foreach ($plain as $table => $sets) {
            $actual = collect(Schema::getIndexes($table))->map(fn ($i) => $i['columns'])->all();
            foreach ($sets as $columns) {
                $this->assertContains($columns, $actual, 'index('.implode(',', $columns).") on $table");
            }
        }

        $primaries = fn (string $table) => collect(Schema::getIndexes($table))->firstWhere('primary', true)['columns'];
        $this->assertSame(['topic_id', 'word_id'], $primaries('vocab_word_topic'));
        $this->assertSame(['user_id'], $primaries('user_learning_settings'));
    }

    public function test_duplicate_bank_words_are_rejected_but_other_parts_of_speech_are_allowed(): void
    {
        VocabWord::factory()->create(['headword_key' => 'lead', 'pos' => 'noun']);
        VocabWord::factory()->create(['headword_key' => 'lead', 'pos' => 'verb']);

        $this->assertRejected(fn () => VocabWord::factory()->create(['headword_key' => 'lead', 'pos' => 'noun']));
    }

    public function test_source_and_licence_are_required_on_bank_words(): void
    {
        $this->assertRejected(fn () => DB::table('vocab_words')->insert([
            'public_id' => 'W1', 'headword' => 'a', 'headword_key' => 'a', 'pos' => 'noun',
            'created_at' => now(), 'updated_at' => now(),
        ]));
    }

    public function test_duplicate_user_words_are_rejected_including_when_pos_is_missing(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();

        UserWord::factory()->create(['user_id' => $user->id, 'term_key' => 'resilient', 'pos' => '']);
        $this->assertRejected(fn () => UserWord::factory()->create(['user_id' => $user->id, 'term_key' => 'resilient', 'pos' => '']));

        // Another part of speech, or another learner, may save the same term.
        UserWord::factory()->create(['user_id' => $user->id, 'term_key' => 'resilient', 'pos' => 'adjective']);
        UserWord::factory()->create(['user_id' => $other->id, 'term_key' => 'resilient', 'pos' => '']);
        $this->assertSame(3, UserWord::count());
    }

    public function test_user_word_defaults_and_casts(): void
    {
        $word = UserWord::factory()->create()->fresh();

        $this->assertSame(UserWordState::NEW, $word->state);
        $this->assertSame(0, $word->box);
        $this->assertNull($word->due_on);
        $this->assertFalse($word->leech);
        $this->assertFalse($word->suspended);
        $this->assertSame(26, strlen($word->public_id));
    }

    public function test_user_word_soft_delete_keeps_the_row_and_its_unique_key(): void
    {
        $user = User::factory()->create();
        $word = UserWord::factory()->create(['user_id' => $user->id, 'term_key' => 'keen', 'pos' => '']);
        $word->delete();

        $this->assertSoftDeleted('user_words', ['id' => $word->id]);
        // The soft-deleted row still holds the key, so the service must restore it instead of inserting.
        $this->assertRejected(fn () => UserWord::factory()->create(['user_id' => $user->id, 'term_key' => 'keen', 'pos' => '']));
        $word->restore();
        $this->assertNotNull(UserWord::find($word->id));
    }

    public function test_decks_soft_delete_and_pivot_uniqueness(): void
    {
        $user = User::factory()->create();
        $deck = VocabDeck::factory()->ownedBy($user)->create();
        $bankWord = VocabWord::factory()->published()->create();
        $mine = UserWord::factory()->create(['user_id' => $user->id]);

        DB::table('vocab_deck_words')->insert(['deck_id' => $deck->id, 'word_id' => $bankWord->id, 'position' => 1]);
        DB::table('vocab_deck_words')->insert(['deck_id' => $deck->id, 'user_word_id' => $mine->id, 'position' => 2]);
        $this->assertRejected(fn () => DB::table('vocab_deck_words')->insert(['deck_id' => $deck->id, 'word_id' => $bankWord->id, 'position' => 3]));
        $this->assertRejected(fn () => DB::table('vocab_deck_words')->insert(['deck_id' => $deck->id, 'user_word_id' => $mine->id, 'position' => 3]));

        $deck->delete();
        $this->assertSoftDeleted('vocab_decks', ['id' => $deck->id]);
        $this->assertSame(2, DB::table('vocab_deck_words')->count());
    }

    public function test_cascade_and_restrict_behaviour(): void
    {
        $user = User::factory()->create();
        $word = VocabWord::factory()->published()->create();
        $sense = VocabSense::factory()->create(['word_id' => $word->id]);
        $topic = VocabTopic::factory()->create();
        $word->topics()->attach($topic);
        $deck = VocabDeck::factory()->ownedBy($user)->create(['topic_id' => $topic->id]);
        $saved = UserWord::factory()->create(['user_id' => $user->id, 'word_id' => $word->id]);
        DB::table('vocab_deck_words')->insert(['deck_id' => $deck->id, 'user_word_id' => $saved->id, 'position' => 1]);
        UserLearningSetting::create(['user_id' => $user->id]);

        $settings = UserLearningSetting::find($user->id);
        $this->assertSame(10, $settings->daily_new_cards);
        $this->assertSame('en-GB', $settings->accent);
        $this->assertTrue($settings->sound);

        // A bank word saved by a learner cannot be hard-deleted (ARCHIVED is the removal state).
        $this->assertRejected(fn () => DB::table('vocab_words')->where('id', $word->id)->delete());

        // Deleting a topic removes only the pivot rows and detaches decks.
        DB::table('vocab_topics')->where('id', $topic->id)->delete();
        $this->assertSame(0, DB::table('vocab_word_topic')->count());
        $this->assertNull($deck->fresh()->topic_id);

        // Deleting the account removes every per-learner row, including deck pivot rows; the bank stays.
        DB::table('users')->where('id', $user->id)->delete();
        $this->assertSame(0, DB::table('user_words')->count());
        $this->assertSame(0, DB::table('vocab_decks')->count());
        $this->assertSame(0, DB::table('vocab_deck_words')->count());
        $this->assertSame(0, DB::table('user_learning_settings')->count());
        $this->assertSame(1, DB::table('vocab_words')->count());

        // Now the bank word is free to delete and takes its senses with it.
        DB::table('vocab_words')->where('id', $word->id)->delete();
        $this->assertSame(0, DB::table('vocab_senses')->where('id', $sense->id)->count());
    }

    public function test_json_columns_round_trip_through_models(): void
    {
        $word = VocabWord::factory()->create(['word_family' => ['noun' => 'resilience']]);
        $sense = VocabSense::factory()->create(['word_id' => $word->id, 'synonyms' => ['tough', 'hardy']]);
        $saved = UserWord::factory()->create(['source_ref' => ['attempt_public_id' => 'A1', 'question_number' => 7]]);

        $this->assertSame(['noun' => 'resilience'], $word->fresh()->word_family);
        $this->assertSame(['tough', 'hardy'], $sense->fresh()->synonyms);
        $this->assertSame(7, $saved->fresh()->source_ref['question_number']);
        $this->assertCount(1, $word->fresh()->senses);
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
