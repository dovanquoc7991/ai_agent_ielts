<?php

namespace Tests\Feature;

use App\Enums\GameSessionStatus;
use App\Enums\GameType;
use App\Enums\XpEventType;
use App\Models\DailyActivity;
use App\Models\GameRound;
use App\Models\GameSession;
use App\Models\User;
use App\Models\UserGamification;
use App\Models\UserWord;
use App\Models\XpLedgerEntry;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary Track VT-3 schema checks: games, XP ledger, daily activity, gamification summary. */
class VocabularyGameSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_exist_and_no_streak_or_deferred_tables(): void
    {
        $this->assertTrue(Schema::hasColumns('game_sessions', ['id', 'public_id', 'user_id', 'game', 'difficulty',
            'source_kind', 'source_ref', 'seed', 'status', 'round_count', 'correct_count', 'score', 'duration_ms',
            'xp_awarded', 'started_at', 'finished_at', 'expires_at']));
        $this->assertTrue(Schema::hasColumns('game_rounds', ['id', 'session_id', 'position', 'user_word_id', 'word_id',
            'payload', 'response', 'is_correct', 'response_ms']));
        $this->assertTrue(Schema::hasColumns('xp_ledger', ['id', 'user_id', 'event_type', 'source_ref', 'delta',
            'dedupe_key', 'day_key', 'created_at']));
        $this->assertFalse(Schema::hasColumn('xp_ledger', 'updated_at'), 'append-only');
        $this->assertTrue(Schema::hasColumns('daily_activity', ['user_id', 'day_key', 'reviews', 'game_rounds',
            'lab_sessions', 'xp', 'goal_met']));
        $this->assertTrue(Schema::hasColumns('user_gamification', ['user_id', 'xp_total', 'level', 'updated_at']));

        // Streak and freezes are derived (architecture 8.2); badges and quests are VT-5.
        $this->assertFalse(Schema::hasColumn('user_gamification', 'freezes_available'));
        $this->assertFalse(Schema::hasTable('user_badges'));
        $this->assertFalse(Schema::hasTable('user_quests'));

        $sessions = collect(Schema::getColumns('game_sessions'))->keyBy('name');
        foreach (['source_ref', 'correct_count', 'score', 'duration_ms', 'finished_at'] as $nullable) {
            $this->assertTrue($sessions[$nullable]['nullable'], "$nullable is nullable");
        }
        foreach (['game', 'difficulty', 'source_kind', 'seed', 'status', 'round_count', 'started_at', 'expires_at'] as $required) {
            $this->assertFalse($sessions[$required]['nullable'], "$required is required");
        }
    }

    public function test_indexes_primary_keys_and_foreign_keys(): void
    {
        $cols = fn (string $table, ?bool $unique = null) => collect(Schema::getIndexes($table))
            ->when($unique !== null, fn ($c) => $c->where('unique', $unique))->pluck('columns')->all();

        $this->assertContains(['public_id'], $cols('game_sessions', true));
        $this->assertContains(['user_id', 'game', 'finished_at'], $cols('game_sessions'));
        $this->assertContains(['status', 'expires_at'], $cols('game_sessions'));
        $this->assertContains(['session_id', 'position'], $cols('game_rounds', true));
        $this->assertContains(['user_word_id'], $cols('game_rounds'));
        $this->assertContains(['user_id', 'dedupe_key'], $cols('xp_ledger', true));
        $this->assertContains(['user_id', 'day_key'], $cols('xp_ledger'));
        $this->assertContains(['user_id', 'day_key'], $cols('daily_activity', true));
        $this->assertContains(['user_id'], $cols('user_gamification', true));

        $fks = function (string $table) {
            $actual = [];
            foreach (Schema::getForeignKeys($table) as $fk) {
                $actual[$fk['columns'][0]] = [$fk['foreign_table'], strtolower($fk['on_delete'])];
            }
            ksort($actual);

            return $actual;
        };
        $this->assertEquals(['user_id' => ['users', 'cascade']], $fks('game_sessions'));
        $this->assertEquals(['session_id' => ['game_sessions', 'cascade'], 'user_word_id' => ['user_words', 'set null'],
            'word_id' => ['vocab_words', 'set null']], $fks('game_rounds'));
        foreach (['xp_ledger', 'daily_activity', 'user_gamification'] as $table) {
            $this->assertEquals(['user_id' => ['users', 'cascade']], $fks($table));
        }
    }

    public function test_session_and_round_model_behaviour(): void
    {
        $session = GameSession::factory()->finished()->create(['game' => GameType::CLOZE])->fresh();
        $this->assertSame(26, strlen($session->public_id));
        $this->assertSame(GameType::CLOZE, $session->game);
        $this->assertSame(GameSessionStatus::FINISHED, $session->status);
        $this->assertSame(0, $session->xp_awarded);

        $round = GameRound::factory()->create(['session_id' => $session->id, 'position' => 1])->fresh();
        $this->assertSame('a', $round->payload['answer']);
        $this->assertNull($round->is_correct);
        $this->assertSame($session->id, $round->session->id);
        $this->assertSame(1, $session->rounds()->count());

        $this->assertRejected(fn () => GameRound::factory()->create(['session_id' => $session->id, 'position' => 1]));
        GameRound::factory()->create(['session_id' => $session->id, 'position' => 2]);
    }

    public function test_deleting_a_user_word_keeps_the_round_and_deleting_the_account_removes_everything(): void
    {
        $user = User::factory()->create();
        $word = UserWord::factory()->create(['user_id' => $user->id]);
        $session = GameSession::factory()->create(['user_id' => $user->id]);
        GameRound::factory()->create(['session_id' => $session->id, 'user_word_id' => $word->id]);

        DB::table('user_words')->where('id', $word->id)->delete();
        $this->assertNull(GameRound::first()->user_word_id);

        XpLedgerEntry::factory()->create(['user_id' => $user->id]);
        DailyActivity::factory()->create(['user_id' => $user->id]);
        UserGamification::factory()->create(['user_id' => $user->id]);
        DB::table('users')->where('id', $user->id)->delete();

        foreach (['game_sessions', 'game_rounds', 'xp_ledger', 'daily_activity', 'user_gamification'] as $table) {
            $this->assertSame(0, DB::table($table)->count(), $table);
        }
    }

    public function test_dedupe_key_makes_xp_awards_idempotent_per_user(): void
    {
        $entry = XpLedgerEntry::factory()->create(['dedupe_key' => 'game:abc']);
        $this->assertSame(XpEventType::GAME_ROUND, $entry->fresh()->event_type);

        $this->assertRejected(fn () => XpLedgerEntry::factory()->create(['user_id' => $entry->user_id, 'dedupe_key' => 'game:abc']));

        // Insert-or-ignore (the award pattern) reports 0 affected rows on a duplicate.
        $row = $entry->only(['user_id', 'event_type', 'source_ref', 'delta', 'dedupe_key', 'day_key']);
        $row['event_type'] = 'GAME_ROUND';
        $row['day_key'] = $entry->day_key->toDateString();
        $this->assertSame(0, DB::table('xp_ledger')->insertOrIgnore($row));
        $this->assertSame(1, XpLedgerEntry::count());

        // The same key for another learner is a different award.
        XpLedgerEntry::factory()->create(['dedupe_key' => 'game:abc']);
        $this->assertSame(2, XpLedgerEntry::count());

        // The ledger is append-only and never negative.
        $this->assertFalse($entry->update(['delta' => 99]));
        $this->assertSame(10, $entry->fresh()->delta);
        $this->assertRejected(fn () => XpLedgerEntry::factory()->create(['delta' => -5]));
    }

    public function test_daily_activity_key_and_gamification_defaults(): void
    {
        $activity = DailyActivity::factory()->create()->fresh();
        $this->assertSame(0, $activity->reviews);
        $this->assertFalse($activity->goal_met);
        $this->assertRejected(fn () => DailyActivity::factory()->create(['user_id' => $activity->user_id]));
        DailyActivity::factory()->create(['user_id' => $activity->user_id, 'day_key' => now()->subDay()->toDateString()]);
        $this->assertSame(2, DailyActivity::count());

        $summary = UserGamification::factory()->create()->fresh();
        $this->assertSame(0, $summary->xp_total);
        $this->assertSame(1, $summary->level);
        $this->assertRejected(fn () => UserGamification::factory()->create(['user_id' => $summary->user_id]));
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
