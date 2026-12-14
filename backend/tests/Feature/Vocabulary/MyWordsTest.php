<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\UserWord;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class MyWordsTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/my-words';

    public function test_guest_is_401(): void
    {
        $this->getJson(self::URL)->assertStatus(401);
        $this->postJson(self::URL, [])->assertStatus(401);
    }

    public function test_save_bank_word_then_duplicate_is_409_with_existing_id(): void
    {
        $w = $this->word('curriculum');
        $this->actingAs($this->learner);

        $id = $this->postJson(self::URL, ['word_id' => $w->public_id, 'note' => 'exam topic'])->assertStatus(201)
            ->assertJsonPath('data.kind', 'bank')->assertJsonPath('data.source', 'BANK')->assertJsonPath('data.state', 'NEW')
            ->assertJsonPath('data.note', 'exam topic')->assertJsonPath('data.word.headword', 'curriculum')
            ->assertJsonPath('data.meaning', 'chuong trinh curriculum')->json('data.id');

        $this->postJson(self::URL, ['word_id' => $w->public_id])->assertStatus(409)->assertJson(['code' => 'conflict', 'reason' => 'already_saved', 'data' => ['id' => $id]]);
        $this->assertSame(1, UserWord::query()->count());
    }

    public function test_cannot_save_unpublished_or_unknown_bank_word(): void
    {
        $draft = $this->word('secret', 'DRAFT');
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['word_id' => $draft->public_id])->assertStatus(422)->assertJsonValidationErrors('word_id');
        $this->postJson(self::URL, ['word_id' => str_repeat('Z', 26)])->assertStatus(422);
    }

    public function test_custom_word_validation(): void
    {
        $this->actingAs($this->learner);
        $this->postJson(self::URL, [])->assertStatus(422)->assertJsonValidationErrors(['word_id', 'term']);
        $this->postJson(self::URL, ['term' => 'foo'])->assertStatus(422)->assertJsonValidationErrors('meaning');
        $this->postJson(self::URL, ['term' => str_repeat('a', 121), 'meaning' => 'x'])->assertStatus(422)->assertJsonValidationErrors('term');
        $this->postJson(self::URL, ['term' => 'foo', 'meaning' => 'x', 'pos' => 'no<un>1'])->assertStatus(422)->assertJsonValidationErrors('pos');
        $this->postJson(self::URL, ['term' => '...', 'meaning' => 'x'])->assertStatus(422)->assertJsonValidationErrors('term');
        $this->postJson(self::URL, ['word_id' => str_repeat('A', 26), 'term' => 'x', 'meaning' => 'y'])->assertStatus(422);
    }

    public function test_custom_word_is_normalised_and_duplicate_ignores_case_and_spacing(): void
    {
        $this->actingAs($this->learner);
        $res = $this->postJson(self::URL, ['term' => '  <b>Break</b>   Even ', 'pos' => 'Noun', 'meaning' => 'hoa von', 'example' => 'We broke even.'])
            ->assertStatus(201)->assertJsonPath('data.kind', 'custom')->assertJsonPath('data.term', 'Break Even')->assertJsonPath('data.pos', 'noun');
        $this->assertSame('break even', UserWord::query()->first()->term_key);

        $this->postJson(self::URL, ['term' => 'BREAK even', 'pos' => 'noun', 'meaning' => 'other'])->assertStatus(409)
            ->assertJsonPath('data.id', $res->json('data.id'));
        // Same term with another part of speech is a different word.
        $this->postJson(self::URL, ['term' => 'break even', 'pos' => 'verb', 'meaning' => 'x'])->assertStatus(201);
    }

    public function test_removed_word_is_restored_with_progress_kept(): void
    {
        $this->actingAs($this->learner);
        $id = $this->postJson(self::URL, ['term' => 'foo', 'meaning' => 'bar'])->json('data.id');
        UserWord::query()->where('public_id', $id)->update(['reps' => 4, 'state' => 'LEARNING']);
        $this->deleteJson(self::URL.'/'.$id)->assertStatus(204);
        $this->assertSoftDeleted('user_words', ['public_id' => $id]);
        $this->getJson(self::URL)->assertJsonCount(0, 'data');

        $this->postJson(self::URL, ['term' => 'Foo', 'meaning' => 'new meaning'])->assertStatus(200)
            ->assertJsonPath('data.id', $id)->assertJsonPath('data.meaning', 'new meaning')->assertJsonPath('data.state', 'LEARNING')->assertJsonPath('restored', true);
        $this->assertSame(1, UserWord::withTrashed()->count());
        $this->assertSame(4, UserWord::query()->first()->reps);
    }

    public function test_list_filters_and_counts(): void
    {
        $w = $this->word('curriculum');
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['word_id' => $w->public_id]);
        $this->postJson(self::URL, ['term' => 'alpha', 'meaning' => 'a']);
        $this->postJson(self::URL, ['term' => 'beta', 'meaning' => 'b']);
        UserWord::query()->where('term', 'beta')->update(['state' => 'MASTERED', 'leech' => true]);
        UserWord::factory()->create(['user_id' => $this->admin->id]); // another user's, never counted

        $this->getJson(self::URL)->assertOk()->assertJsonCount(3, 'data')->assertJsonPath('counts.NEW', 2)
            ->assertJsonPath('counts.MASTERED', 1)->assertJsonPath('counts.total', 3)->assertJsonPath('counts.leech', 1)
            ->assertJsonStructure(['links', 'meta']);
        $this->getJson(self::URL.'?state=MASTERED')->assertJsonCount(1, 'data')->assertJsonPath('counts.total', 3);
        $this->getJson(self::URL.'?source=BANK')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?q=alp')->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?state=BOGUS')->assertStatus(422);
        $this->getJson(self::URL.'?source=BOGUS')->assertStatus(422);
    }

    public function test_list_sort_recent_is_default_and_alpha_orders_by_term(): void
    {
        $this->actingAs($this->learner);
        foreach (['mango', 'apple', 'zebra'] as $term) {
            $this->postJson(self::URL, ['term' => $term, 'meaning' => 'x']);
        }

        $this->getJson(self::URL)->assertOk()->assertJsonPath('data.0.term', 'zebra');
        $this->getJson(self::URL.'?sort=recent')->assertJsonPath('data.0.term', 'zebra');
        $this->getJson(self::URL.'?sort=alpha')->assertOk()
            ->assertJsonPath('data.0.term', 'apple')->assertJsonPath('data.2.term', 'zebra');
        $this->getJson(self::URL.'?sort=bogus')->assertStatus(422);
    }

    public function test_update_custom_and_bank_rules(): void
    {
        $w = $this->word('curriculum');
        $this->actingAs($this->learner);
        $custom = $this->postJson(self::URL, ['term' => 'foo', 'meaning' => 'bar'])->json('data.id');
        $bank = $this->postJson(self::URL, ['word_id' => $w->public_id])->json('data.id');
        $this->postJson(self::URL, ['term' => 'taken', 'meaning' => 'x']);

        $this->patchJson(self::URL.'/'.$custom, ['meaning' => 'new', 'note' => 'n', 'term' => 'Foo2'])->assertOk()
            ->assertJsonPath('data.meaning', 'new')->assertJsonPath('data.term', 'Foo2');
        $this->patchJson(self::URL.'/'.$custom, ['term' => 'TAKEN'])->assertStatus(409)->assertJson(['reason' => 'already_saved']);
        $this->patchJson(self::URL.'/'.$custom, ['meaning' => ''])->assertStatus(422);

        $this->patchJson(self::URL.'/'.$bank, ['note' => 'mine'])->assertOk()->assertJsonPath('data.note', 'mine');
        $this->patchJson(self::URL.'/'.$bank, ['meaning' => 'hack'])->assertStatus(422)->assertJsonValidationErrors('meaning');
        $this->patchJson(self::URL.'/'.$bank, ['term' => 'hack'])->assertStatus(422)->assertJsonValidationErrors('term');
    }

    public function test_other_users_rows_are_404_and_untouched(): void
    {
        $mine = UserWord::factory()->create(['user_id' => $this->learner->id]);
        $this->actingAs(User::factory()->create());
        $this->patchJson(self::URL.'/'.$mine->public_id, ['note' => 'x'])->assertStatus(404);
        $this->deleteJson(self::URL.'/'.$mine->public_id)->assertStatus(404);
        $this->getJson(self::URL)->assertJsonCount(0, 'data');
        $this->assertNull($mine->fresh()->deleted_at);
    }

    public function test_archived_bank_word_keeps_the_saved_row_but_hides_content(): void
    {
        $w = $this->word('curriculum');
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['word_id' => $w->public_id]);
        $w->update(['status' => 'ARCHIVED']);
        $this->getJson(self::URL)->assertJsonPath('data.0.term', 'curriculum')->assertJsonPath('data.0.word_available', false)
            ->assertJsonPath('data.0.word', null)->assertJsonPath('data.0.meaning', null);
    }

    public function test_writes_are_throttled_by_the_vocab_write_limiter(): void
    {
        $this->actingAs($this->learner);
        // Fill only the named limiter's bucket (the global 60/min bucket stays empty), then a write is refused.
        $key = md5('vocab-write'.'u:'.$this->learner->id);
        for ($i = 0; $i < 60; $i++) {
            RateLimiter::hit($key, 60);
        }
        $this->postJson(self::URL, ['term' => 'extra', 'meaning' => 'm'])->assertStatus(429)->assertJson(['code' => 'rate_limited']);
        $this->getJson(self::URL)->assertOk(); // reads are not behind vocab-write
        $this->assertSame(0, UserWord::query()->count());
    }

    public function test_renaming_onto_own_removed_word_takes_its_place(): void
    {
        $this->actingAs($this->learner);
        $gone = $this->postJson(self::URL, ['term' => 'old', 'meaning' => 'x'])->json('data.id');
        $keep = $this->postJson(self::URL, ['term' => 'new', 'meaning' => 'y'])->json('data.id');
        $this->deleteJson(self::URL.'/'.$gone)->assertStatus(204);

        $this->patchJson(self::URL.'/'.$keep, ['term' => 'OLD'])->assertOk()->assertJsonPath('data.term', 'OLD')->assertJsonPath('data.id', $keep);
        $this->assertSame(1, UserWord::withTrashed()->count()); // the tombstone is gone, not a dead-end 409
        $this->assertSame('old', UserWord::query()->first()->term_key);
        // Another user's removed word never matters.
        $other = UserWord::factory()->create(['user_id' => $this->admin->id, 'term' => 'zzz', 'term_key' => 'zzz']);
        $other->delete();
        $this->patchJson(self::URL.'/'.$keep, ['term' => 'zzz'])->assertOk();
        $this->assertSame(1, UserWord::withTrashed()->where('user_id', $this->admin->id)->count());
    }

    public function test_rename_race_on_the_unique_key_is_never_a_500(): void
    {
        $this->actingAs($this->learner);
        $id = $this->postJson(self::URL, ['term' => 'mine', 'meaning' => 'x'])->json('data.id');
        $uid = $this->learner->id;
        // A competing writer takes the new key right before our UPDATE hits the unique index.
        UserWord::updating(function () use ($uid) {
            DB::table('user_words')->insert(['public_id' => (string) Str::ulid(), 'user_id' => $uid, 'term' => 'raced', 'term_key' => 'raced',
                'pos' => '', 'source' => 'MANUAL', 'state' => 'NEW', 'created_at' => now(), 'updated_at' => now()]);
        });
        $res = $this->patchJson(self::URL.'/'.$id, ['term' => 'raced']);
        UserWord::flushEventListeners();
        $this->assertContains($res->status(), [409, 422]);
        $this->assertSame('mine', UserWord::query()->where('public_id', $id)->first()->term_key);
    }

    public function test_patch_can_clear_optional_fields(): void
    {
        $this->actingAs($this->learner);
        $id = $this->postJson(self::URL, ['term' => 'foo', 'pos' => 'noun', 'meaning' => 'm', 'example' => 'e', 'note' => 'n'])->json('data.id');
        $this->patchJson(self::URL.'/'.$id, ['pos' => null, 'example' => null, 'note' => null])->assertOk()
            ->assertJsonPath('data.pos', null)->assertJsonPath('data.example', null)->assertJsonPath('data.note', null);
        $row = UserWord::query()->where('public_id', $id)->first();
        $this->assertSame('', $row->pos);
        $this->assertSame('foo', $row->term_key);
        // Clearing the pos made it collide-checkable: the same term without pos is now taken.
        $this->postJson(self::URL, ['term' => 'foo', 'meaning' => 'again'])->assertStatus(409);
        $this->patchJson(self::URL.'/'.$id, ['meaning' => null])->assertStatus(422);
    }

    public function test_saved_word_cap_is_enforced_with_limit_reached(): void
    {
        config(['vocabulary.limits.user_words' => 2]);
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['term' => 'a', 'meaning' => 'm'])->assertStatus(201);
        $b = $this->postJson(self::URL, ['term' => 'b', 'meaning' => 'm'])->assertStatus(201)->json('data.id');
        $this->postJson(self::URL, ['term' => 'c', 'meaning' => 'm'])->assertStatus(422)->assertJson(['reason' => 'limit_reached'])->assertJsonValidationErrors('term');
        $this->assertSame(2, UserWord::query()->count());
        // Other learners are unaffected; removing a word frees a slot; restoring counts against the cap.
        $this->actingAs($this->admin)->postJson(self::URL, ['term' => 'a', 'meaning' => 'm'])->assertStatus(201);
        $this->actingAs($this->learner)->deleteJson(self::URL.'/'.$b)->assertStatus(204);
        $this->postJson(self::URL, ['term' => 'c', 'meaning' => 'm'])->assertStatus(201);
        $this->postJson(self::URL, ['term' => 'b', 'meaning' => 'm'])->assertStatus(422)->assertJson(['reason' => 'limit_reached']);
    }
}
