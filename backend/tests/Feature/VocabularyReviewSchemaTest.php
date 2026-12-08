<?php

namespace Tests\Feature;

use App\Enums\VocabRating;
use App\Enums\VocabReviewSource;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary Track VT-2 schema checks: the append-only review log. */
class VocabularyReviewSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_exist_and_scheduler_state_is_on_user_words(): void
    {
        $this->assertTrue(Schema::hasColumns('vocab_reviews', ['id', 'user_id', 'user_word_id', 'client_event_id',
            'source', 'rating', 'box_before', 'box_after', 'due_after', 'day_key', 'reviewed_at', 'client_reviewed_at',
            'received_at', 'latency_ms', 'applied']));
        $this->assertFalse(Schema::hasColumn('vocab_reviews', 'updated_at'), 'append-only');
        $this->assertFalse(Schema::hasColumn('vocab_reviews', 'created_at'));

        $this->assertTrue(Schema::hasColumns('user_words', ['state', 'box', 'due_on', 'reps', 'lapses',
            'consecutive_correct', 'last_failed_on', 'last_reviewed_at', 'leech', 'suspended', 'times_correct',
            'times_wrong']));

        $columns = collect(Schema::getColumns('vocab_reviews'))->keyBy('name');
        foreach (['due_after', 'client_reviewed_at', 'latency_ms'] as $nullable) {
            $this->assertTrue($columns[$nullable]['nullable'], "$nullable is nullable");
        }
        foreach (['client_event_id', 'source', 'rating', 'box_before', 'box_after', 'day_key', 'reviewed_at', 'received_at', 'applied'] as $required) {
            $this->assertFalse($columns[$required]['nullable'], "$required is required");
        }
    }

    public function test_indexes_and_foreign_keys(): void
    {
        $indexes = collect(Schema::getIndexes('vocab_reviews'));
        $this->assertContains(['user_id', 'client_event_id'], $indexes->where('unique', true)->pluck('columns')->all());
        $this->assertContains(['user_id', 'day_key'], $indexes->pluck('columns')->all());
        $this->assertContains(['user_word_id', 'reviewed_at'], $indexes->pluck('columns')->all());

        $actual = [];
        foreach (Schema::getForeignKeys('vocab_reviews') as $fk) {
            $actual[$fk['columns'][0]] = [$fk['foreign_table'], strtolower($fk['on_delete'])];
        }
        ksort($actual);
        $this->assertEquals(['user_id' => ['users', 'cascade'], 'user_word_id' => ['user_words', 'cascade']], $actual);
    }

    public function test_client_event_id_is_the_idempotency_key_per_user(): void
    {
        $word = UserWord::factory()->create();
        $review = VocabReview::factory()->create(['user_word_id' => $word->id, 'user_id' => $word->user_id]);

        $this->assertRejected(fn () => VocabReview::factory()->create([
            'user_word_id' => $word->id, 'user_id' => $word->user_id, 'client_event_id' => $review->client_event_id,
        ]));

        // The same id from another learner is a different event.
        $other = UserWord::factory()->create();
        VocabReview::factory()->create([
            'user_word_id' => $other->id, 'user_id' => $other->user_id, 'client_event_id' => $review->client_event_id,
        ]);
        $this->assertSame(2, VocabReview::count());
    }

    public function test_model_casts_relations_and_append_only_guard(): void
    {
        $review = VocabReview::factory()->create(['source' => VocabReviewSource::GAME, 'rating' => VocabRating::AGAIN,
            'applied' => false, 'latency_ms' => 850])->fresh();

        $this->assertSame(VocabReviewSource::GAME, $review->source);
        $this->assertSame(VocabRating::AGAIN, $review->rating);
        $this->assertFalse($review->applied);
        $this->assertSame(26, strlen($review->client_event_id));
        $this->assertSame($review->user_word_id, $review->userWord->id);
        $this->assertSame($review->user_id, $review->user->id);

        $this->assertFalse($review->update(['rating' => VocabRating::EASY]));
        $this->assertSame(VocabRating::AGAIN, $review->fresh()->rating);
    }

    public function test_deleting_the_user_word_or_the_account_removes_reviews(): void
    {
        $word = UserWord::factory()->create();
        VocabReview::factory()->count(2)->create(['user_word_id' => $word->id, 'user_id' => $word->user_id]);
        DB::table('user_words')->where('id', $word->id)->delete();
        $this->assertSame(0, VocabReview::count());

        $user = User::factory()->create();
        $mine = UserWord::factory()->create(['user_id' => $user->id]);
        VocabReview::factory()->create(['user_word_id' => $mine->id, 'user_id' => $user->id]);
        DB::table('users')->where('id', $user->id)->delete();
        $this->assertSame(0, VocabReview::count());
    }

    public function test_soft_deleting_a_user_word_keeps_its_history(): void
    {
        $word = UserWord::factory()->create();
        VocabReview::factory()->create(['user_word_id' => $word->id, 'user_id' => $word->user_id]);
        $word->delete();

        $this->assertSame(1, VocabReview::count());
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
