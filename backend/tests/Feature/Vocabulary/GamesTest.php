<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\VocabDeckStatus;
use App\Models\GameRound;
use App\Models\GameSession;
use App\Models\Subscription;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabReview;
use App\Models\VocabWord;
use App\Models\XpLedgerEntry;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/** VT-3 game flow: create, answer once, finish, limits, expiry, ownership. */
class GamesTest extends VocabularyTestCase
{
    private const GAMES = '/api/v1/vocabulary/games';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->actingAs($this->learner);
    }

    /** Learner's own custom words with an example that contains the term. @return list<UserWord> */
    private function myWords(int $n = 12, ?User $user = null): array
    {
        $out = [];
        for ($i = 1; $i <= $n; $i++) {
            $term = 'lexeme'.chr(96 + $i);
            $out[] = UserWord::factory()->create(['user_id' => ($user ?? $this->learner)->id, 'term' => $term, 'term_key' => $term, 'pos' => 'noun',
                'meaning' => "Meaning number $i.", 'example' => "We use the $term in a sentence."]);
        }

        return $out;
    }

    private function create(array $over = [])
    {
        return $this->postJson(self::GAMES, $over + ['game' => 'MULTIPLE_CHOICE', 'source_kind' => 'MY_WORDS']);
    }

    private function key(string $sessionId, int $position): array
    {
        return GameRound::query()->whereHas('session', fn ($q) => $q->where('public_id', $sessionId))->where('position', $position)->firstOrFail()->payload['key'];
    }

    private function answer(string $id, int $pos, mixed $response)
    {
        return $this->postJson(self::GAMES."/$id/answer", ['position' => $pos, 'response' => $response, 'response_ms' => 1200]);
    }

    public function test_guest_is_401(): void
    {
        $this->app['auth']->forgetGuards();
        $this->postJson(self::GAMES, [])->assertStatus(401);
        $this->getJson(self::GAMES)->assertStatus(401);
        $this->getJson('/api/v1/vocabulary/gamification')->assertStatus(401);
    }

    public function test_create_returns_prompts_and_options_but_never_the_key(): void
    {
        $this->myWords();
        $res = $this->create()->assertCreated()->assertJsonPath('data.status', 'ACTIVE')->assertJsonPath('data.round_count', 10)->assertJsonCount(10, 'data.rounds');
        $first = $res->json('data.rounds.0');
        $this->assertSame(1, $first['position']);
        $this->assertCount(4, $first['options']);
        $this->assertFalse($first['answered']);
        $body = $res->getContent();
        foreach (['"answer"', '"key"', '"explanation"', '"correct'] as $needle) {
            $this->assertStringNotContainsString($needle, $body);
        }
        $this->assertSame(10, GameRound::query()->count());
        $this->assertArrayHasKey('answer', GameRound::query()->first()->payload['key']);
        // The same holds when the session is read again.
        $this->getJson(self::GAMES.'/'.$res->json('data.id'))->assertOk()->assertJsonMissingPath('data.rounds.0.result');
        $this->assertStringNotContainsString('"answer"', $this->getJson(self::GAMES.'/'.$res->json('data.id'))->getContent());
    }

    public function test_validation_and_not_enough_words(): void
    {
        $this->create(['game' => 'CHESS'])->assertStatus(422)->assertJsonValidationErrors('game');
        $this->create(['source_kind' => 'DECK'])->assertStatus(422)->assertJsonValidationErrors('source_ref');
        $this->create(['source_kind' => 'TOPIC', 'source_ref' => 'Not A Slug'])->assertStatus(422)->assertJsonValidationErrors('source_ref');
        $this->create(['round_count' => 99])->assertStatus(422)->assertJsonValidationErrors('round_count');
        $this->create(['difficulty' => 'INSANE'])->assertStatus(422)->assertJsonValidationErrors('difficulty');

        $this->myWords(5);
        $this->create()->assertStatus(422)->assertJsonPath('reason', 'not_enough_words')->assertJsonPath('minimum', 6)->assertJsonPath('available', 5);
        $this->assertSame(0, GameSession::query()->count());
    }

    public function test_round_count_is_capped_by_the_words_and_other_users_words_are_not_used(): void
    {
        $this->myWords(7);
        $this->myWords(12, User::factory()->create());
        $this->create()->assertCreated()->assertJsonPath('data.round_count', 7);
        $this->create(['round_count' => 3])->assertCreated()->assertJsonPath('data.round_count', 3);
    }

    public function test_topic_and_deck_sources(): void
    {
        for ($i = 1; $i <= 8; $i++) {
            $w = $this->word('bankword'.chr(96 + $i));
            $w->senses()->update(['definition_en' => "Definition $i of the bank word.", 'example_en' => 'A bankword'.chr(96 + $i).' example.']);
        }
        $this->create(['source_kind' => 'TOPIC', 'source_ref' => 'education'])->assertCreated()->assertJsonPath('data.round_count', 8);
        $this->create(['source_kind' => 'TOPIC', 'source_ref' => 'no-such-topic'])->assertNotFound();

        $deck = VocabDeck::factory()->create(['status' => VocabDeckStatus::PUBLISHED]);
        foreach (VocabWord::query()->get() as $i => $w) {
            VocabDeckWord::query()->create(['deck_id' => $deck->id, 'word_id' => $w->id, 'position' => $i]);
        }
        $this->create(['source_kind' => 'DECK', 'source_ref' => $deck->public_id, 'game' => 'TYPE_WORD'])->assertCreated()->assertJsonPath('data.round_count', 8);

        $draft = VocabDeck::factory()->create(['status' => VocabDeckStatus::DRAFT]);
        $other = VocabDeck::factory()->ownedBy(User::factory()->create())->create();
        $this->create(['source_kind' => 'DECK', 'source_ref' => $draft->public_id])->assertNotFound();
        $this->create(['source_kind' => 'DECK', 'source_ref' => $other->public_id])->assertNotFound();
    }

    public function test_answer_once_with_instant_feedback_and_idempotent_resend(): void
    {
        $this->myWords();
        $id = $this->create()->json('data.id');
        $key = $this->key($id, 1);

        $this->answer($id, 1, $key['answer'])->assertOk()->assertJsonPath('data.correct', true)->assertJsonPath('data.duplicate', false)
            ->assertJsonPath('data.correct_answer.index', $key['answer'])->assertJsonPath('data.correct_answer.text', $key['text'])
            ->assertJsonPath('data.position', 1);
        $wrong = ($key['answer'] + 1) % 4;
        $this->answer($id, 1, $wrong)->assertOk()->assertJsonPath('data.correct', true)->assertJsonPath('data.duplicate', true);
        $this->assertTrue(GameRound::query()->where('position', 1)->first()->is_correct);

        $k2 = $this->key($id, 2);
        $this->answer($id, 2, ($k2['answer'] + 1) % 4)->assertOk()->assertJsonPath('data.correct', false)->assertJsonPath('data.correct_answer.index', $k2['answer']);
        $this->answer($id, 2, $k2['answer'])->assertOk()->assertJsonPath('data.duplicate', true);
        $this->assertSame(1, (int) DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->where('usage_date', '2026-12-08')->value('used_count'));

        // Only answered rounds reveal their result when the session is read again.
        $show = $this->getJson(self::GAMES."/$id")->assertOk();
        $this->assertTrue($show->json('data.rounds.0.answered'));
        $this->assertSame($key['text'], $show->json('data.rounds.0.result.correct_answer.text'));
        $this->assertArrayNotHasKey('result', $show->json('data.rounds.2'));
    }

    public function test_zero_hearts_block_game_start_and_every_answer_but_keep_stored_answers_idempotent(): void
    {
        $this->myWords();
        $id = $this->create()->assertCreated()->json('data.id');
        $first = $this->key($id, 1);
        $this->answer($id, 1, $first['answer'])->assertOk()->assertJsonPath('data.correct', true);

        DB::table('daily_heart_usages')->insert([
            'user_id' => $this->learner->id, 'usage_date' => '2026-12-08', 'used_count' => 5,
        ]);
        $this->create()->assertForbidden()->assertJsonPath('reason', 'hearts_exhausted')->assertJsonPath('hearts.remaining', 0);

        $second = $this->key($id, 2);
        foreach ([$second['answer'], ($second['answer'] + 1) % 4] as $response) {
            $this->answer($id, 2, $response)->assertForbidden()
                ->assertJsonPath('reason', 'hearts_exhausted')
                ->assertJsonPath('hearts.daily_limit', 5)
                ->assertJsonPath('hearts.used_today', 5)
                ->assertJsonPath('hearts.remaining', 0);
        }
        $sessionId = GameSession::query()->where('public_id', $id)->value('id');
        $this->assertNull(GameRound::query()->where('session_id', $sessionId)->where('position', 2)->value('is_correct'));
        $this->assertSame(5, (int) DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->where('usage_date', '2026-12-08')->value('used_count'));

        $this->answer($id, 1, $first['answer'])->assertOk()->assertJsonPath('data.correct', true);
        $this->getJson('/api/v1/vocabulary/review/queue')->assertOk();
    }

    public function test_heart_limit_comes_from_config(): void
    {
        config(['vocabulary.hearts.daily_limit.FREE' => 1]);
        $this->myWords();
        $id = $this->create()->assertCreated()->json('data.id');
        $key = $this->key($id, 1);
        $this->answer($id, 1, ($key['answer'] + 1) % 4)->assertOk()->assertJsonPath('data.correct', false);
        $this->create()->assertForbidden()->assertJsonPath('reason', 'hearts_exhausted')->assertJsonPath('hearts.daily_limit', 1);
    }

    public function test_active_plus_subscription_has_unlimited_incorrect_answers(): void
    {
        $paid = User::factory()->create();
        Subscription::factory()->create(['user_id' => $paid->id, 'tier' => 'PLUS']);
        DB::table('daily_heart_usages')->insert([
            'user_id' => $paid->id, 'usage_date' => '2026-12-08', 'used_count' => 255,
        ]);
        $this->myWords(6, $paid);
        $this->actingAs($paid);
        $id = $this->create()->assertCreated()->json('data.id');
        $key = $this->key($id, 1);

        $this->answer($id, 1, ($key['answer'] + 1) % 4)->assertOk()->assertJsonPath('data.correct', false);
        $this->create()->assertCreated();
        $this->assertSame(255, (int) DB::table('daily_heart_usages')->where('user_id', $paid->id)->where('usage_date', '2026-12-08')->value('used_count'));
        $this->getJson('/api/v1/me/plan')->assertOk()->assertJsonPath('data.tier', 'PLUS')
            ->assertJsonPath('data.hearts.daily_limit', null)->assertJsonPath('data.hearts.remaining', null);
    }

    public function test_answer_validation_and_ownership(): void
    {
        $this->myWords();
        $id = $this->create()->json('data.id');
        $this->answer($id, 99, 0)->assertStatus(422)->assertJsonPath('reason', 'unknown_round');
        $this->answer($id, 0, 0)->assertStatus(422)->assertJsonValidationErrors('position');
        $this->answer($id, 1, 7)->assertStatus(422)->assertJsonPath('reason', 'invalid_response');
        $this->answer($id, 1, 'abc')->assertStatus(422)->assertJsonPath('reason', 'invalid_response');
        $this->postJson(self::GAMES."/$id/answer", ['position' => 1])->assertStatus(422)->assertJsonValidationErrors('response');
        $this->assertNull(GameRound::query()->where('position', 1)->first()->is_correct, 'a rejected response is not stored');

        $stranger = User::factory()->create();
        $this->actingAs($stranger);
        $this->answer($id, 1, 0)->assertNotFound();
        $this->getJson(self::GAMES."/$id")->assertNotFound();
        $this->postJson(self::GAMES."/$id/finish")->assertNotFound();
        $this->getJson(self::GAMES)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_review_source_uses_only_words_that_need_review_and_skip_counts_as_wrong(): void
    {
        $words = $this->myWords(8);
        $this->create(['source_kind' => 'REVIEW'])->assertStatus(422)->assertJsonPath('reason', 'not_enough_words');
        foreach (array_slice($words, 0, 7) as $w) {
            $w->forceFill(['due_on' => '2026-12-07', 'box' => 2])->save();
        }
        $id = $this->create(['source_kind' => 'REVIEW', 'round_count' => 5])->assertCreated()->assertJsonPath('data.source_kind', 'REVIEW')->json('data.id');
        $this->postJson(self::GAMES."/$id/answer", ['position' => 1, 'skipped' => true, 'response_ms' => 900])->assertOk()
            ->assertJsonPath('data.correct', false)->assertJsonPath('data.duplicate', false);
        $this->postJson(self::GAMES."/$id/answer", ['position' => 2])->assertStatus(422);
        $this->answer($id, 2, $this->key($id, 2)['answer'])->assertJsonPath('data.correct', true);
        $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.correct_count', 1)->assertJsonPath('data.best_streak', 1)
            ->assertJsonPath('data.avg_response_ms', 1050);
        // The skipped (due) word is due today again, the right one moved on.
        $this->assertSame(2, VocabReview::query()->count());
    }

    public function test_stats_list_the_games_with_scores_of_the_own_finished_sessions(): void
    {
        $this->myWords();
        $id = $this->create(['difficulty' => 'EASY', 'round_count' => 5])->json('data.id');
        foreach ([1, 2] as $p) {
            $this->answer($id, $p, $this->key($id, $p)['answer']);
        }
        $this->postJson(self::GAMES."/$id/finish")->assertOk();
        $rows = collect($this->getJson(self::GAMES.'/stats')->assertOk()->assertJsonCount(4, 'data')->json('data'));
        $mc = $rows->firstWhere('game', 'MULTIPLE_CHOICE');
        $this->assertSame(1, $mc['sessions']);
        $this->assertSame(40, $mc['best_score_pct']);
        $this->assertSame(40, $mc['last_score_pct']);
        $this->assertNull($rows->firstWhere('game', 'CLOZE')['best_score_pct']);
        $this->actingAs($this->admin);
        $this->assertSame(0, collect($this->getJson(self::GAMES.'/stats')->json('data'))->sum('sessions'));
    }

    public function test_finish_scores_from_stored_responses_awards_xp_once_and_updates_counters_only(): void
    {
        $words = $this->myWords();
        $id = $this->create(['difficulty' => 'EASY'])->json('data.id');
        foreach ([1, 2, 3] as $p) {
            $this->answer($id, $p, $this->key($id, $p)['answer'])->assertJsonPath('data.correct', true);
        }
        foreach ([4, 5] as $p) {
            $this->answer($id, $p, ($this->key($id, $p)['answer'] + 1) % 4)->assertJsonPath('data.correct', false);
        }
        $before = UserWord::query()->get()->keyBy('id')->map->only(['box', 'state', 'due_on', 'reps'])->all();

        $res = $this->postJson(self::GAMES."/$id/finish")->assertOk()
            ->assertJsonPath('data.status', 'FINISHED')->assertJsonPath('data.correct_count', 3)->assertJsonPath('data.answered', 5)
            ->assertJsonPath('data.round_count', 10)->assertJsonPath('data.accuracy', 0.3)->assertJsonPath('data.score', 30)
            // xp_total includes the +10 daily quest bonus (VT-5) next to the 6 XP of the game itself.
            ->assertJsonPath('data.xp_awarded', 6)->assertJsonPath('data.xp.xp_total', 16)->assertJsonPath('data.xp.level', 1)
            ->assertJsonCount(2, 'data.missed');
        $this->assertNotNull($res->json('data.duration_ms'));
        $this->assertSame(['position' => 4], array_intersect_key($res->json('data.missed.0'), ['position' => 1]));

        $ledger = XpLedgerEntry::query()->where('user_id', $this->learner->id)->where('event_type', 'GAME_ROUND')->get();
        $this->assertCount(1, $ledger);
        $this->assertSame('game:'.$id, $ledger[0]->dedupe_key);
        $this->assertSame(6, $ledger[0]->delta);
        $this->assertSame(1, XpLedgerEntry::query()->where('user_id', $this->learner->id)->where('event_type', 'QUEST')->count(), 'the play_game quest bonus');

        // Counters changed. The two missed words now need review (as after a flashcard practice); the right ones are untouched.
        $this->assertSame(3, (int) UserWord::query()->sum('times_correct'));
        $this->assertSame(2, (int) UserWord::query()->sum('times_wrong'));
        $after = UserWord::query()->get()->keyBy('id')->map->only(['box', 'state', 'due_on', 'reps'])->all();
        $changed = array_keys(array_filter($after, fn ($row, $id) => $row['reps'] !== $before[$id]['reps'], ARRAY_FILTER_USE_BOTH));
        $this->assertCount(2, $changed);
        $this->assertSame(2, UserWord::query()->whereIn('id', $changed)->where('due_on', '2026-12-08')->count());
        $this->assertSame(2, VocabReview::query()->where('source', 'PRACTICE')->count());
        $this->assertSame(5, (int) DB::table('daily_activity')->value('game_rounds'));

        // Finishing again returns the same summary and pays nothing.
        $again = $this->postJson(self::GAMES."/$id/finish")->assertOk();
        $this->assertSame($res->json('data'), $again->json('data'));
        $this->assertSame(2, XpLedgerEntry::query()->count());
        $this->assertSame(3, (int) UserWord::query()->sum('times_correct'));

        // The finished session accepts no new answers (stored ones are still returned).
        $this->answer($id, 6, 0)->assertStatus(409)->assertJsonPath('reason', 'session_finished');
        $this->answer($id, 1, 0)->assertOk()->assertJsonPath('data.duplicate', true);
        unset($words);
    }

    public function test_completing_every_round_adds_the_bonus(): void
    {
        $this->myWords(6);
        $id = $this->create()->json('data.id');
        for ($p = 1; $p <= 6; $p++) {
            $this->answer($id, $p, $this->key($id, $p)['answer'])->assertOk();
        }
        $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.xp_awarded', 6 * 2 + 5)->assertJsonPath('data.accuracy', 1);
    }

    public function test_all_four_games_play_end_to_end(): void
    {
        $this->myWords();
        // TYPE_WORD: typed answer from the key.
        $id = $this->create(['game' => 'TYPE_WORD', 'round_count' => 6])->assertCreated()->json('data.id');
        $this->assertSame('TYPE', $this->getJson(self::GAMES."/$id")->json('data.rounds.0.kind'));
        $this->answer($id, 1, strtoupper($this->key($id, 1)['text']).' ')->assertJsonPath('data.correct', true);
        $this->answer($id, 2, 'nope')->assertJsonPath('data.correct', false)->assertJsonPath('data.correct_answer.text', $this->key($id, 2)['text']);

        // CLOZE: the blank hides the term.
        $c = $this->create(['game' => 'CLOZE', 'round_count' => 6])->assertCreated();
        $prompt = $c->json('data.rounds.0.prompt');
        $this->assertStringContainsString('_____', $prompt);
        $this->assertStringNotContainsString($this->key($c->json('data.id'), 1)['text'], $prompt);
        $this->answer($c->json('data.id'), 1, $this->key($c->json('data.id'), 1)['answer'])->assertJsonPath('data.correct', true);

        // MATCH_PAIRS: a board is all-or-nothing.
        $m = $this->create(['game' => 'MATCH_PAIRS'])->assertCreated()->assertJsonPath('data.round_count', 5);
        $mid = $m->json('data.id');
        $this->assertCount(6, $m->json('data.rounds.0.left'));
        $this->answer($mid, 1, $this->key($mid, 1)['mapping'])->assertJsonPath('data.correct', true)->assertJsonPath('data.pairs_correct', 6);
        $bad = $this->key($mid, 2)['mapping'];
        [$bad[0], $bad[1]] = [$bad[1], $bad[0]];
        $this->answer($mid, 2, $bad)->assertJsonPath('data.correct', false)->assertJsonPath('data.pairs_correct', 4);
        $this->assertSame(2, (int) DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->where('usage_date', '2026-12-08')->value('used_count'),
            'the incorrect Match Pairs board is one answer event, regardless of the two missed pairs');
        $this->answer($mid, 3, [0, 1])->assertStatus(422)->assertJsonPath('reason', 'invalid_response');
        $fin = $this->postJson(self::GAMES."/$mid/finish")->assertOk()->assertJsonPath('data.correct_count', 1);
        $this->assertCount(2, $fin->json('data.missed'), 'the two swapped pairs are missed');
        $this->assertSame(10, (int) UserWord::query()->sum('times_correct'), 'pair counters: 6 + 4 right');
        $this->assertSame(2, (int) UserWord::query()->sum('times_wrong'));
    }

    public function test_cloze_needs_examples_that_contain_the_headword(): void
    {
        $this->myWords(8);
        UserWord::query()->update(['example' => 'This sentence never uses the term.']);
        $this->create(['game' => 'CLOZE'])->assertStatus(422)->assertJsonPath('reason', 'not_enough_words')->assertJsonPath('available', 0);
        UserWord::query()->limit(6)->get()->each(fn ($w) => $w->update(['example' => "A sentence with {$w->term} inside."]));
        $this->create(['game' => 'CLOZE'])->assertCreated()->assertJsonPath('data.round_count', 6);
    }

    public function test_expired_session_is_abandoned_and_refuses_answers_and_finish(): void
    {
        $this->myWords();
        $id = $this->create()->json('data.id');
        $this->answer($id, 1, $this->key($id, 1)['answer'])->assertOk();
        $this->travel(61)->minutes();

        $this->answer($id, 2, 0)->assertStatus(409)->assertJsonPath('reason', 'session_expired');
        $this->assertSame('ABANDONED', GameSession::query()->first()->status->value);
        $this->postJson(self::GAMES."/$id/finish")->assertStatus(409)->assertJsonPath('reason', 'session_expired');
        $this->assertSame(0, XpLedgerEntry::query()->count(), 'an abandoned game earns nothing');
        $this->answer($id, 1, 0)->assertOk()->assertJsonPath('data.duplicate', true);
    }

    public function test_expire_command_abandons_overdue_sessions_only(): void
    {
        $this->myWords();
        $old = $this->create()->json('data.id');
        $this->travel(2)->hours();
        $fresh = $this->create()->json('data.id');
        Artisan::call('games:expire');
        $this->assertSame('ABANDONED', GameSession::query()->where('public_id', $old)->first()->status->value);
        $this->assertSame('ACTIVE', GameSession::query()->where('public_id', $fresh)->first()->status->value);
    }

    public function test_history_is_paginated_and_own_only(): void
    {
        $this->myWords();
        $a = $this->create()->json('data.id');
        $b = $this->create()->json('data.id');
        $this->postJson(self::GAMES."/$a/finish")->assertOk();
        GameSession::factory()->create(['user_id' => User::factory()->create()->id]);

        $res = $this->getJson(self::GAMES.'?per_page=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 2);
        $this->assertSame($b, $res->json('data.0.id'));
        $this->assertArrayNotHasKey('rounds', $res->json('data.0'));
        $this->getJson(self::GAMES.'?page=2&per_page=1')->assertJsonPath('data.0.id', $a)->assertJsonPath('data.0.status', 'FINISHED');
        $this->getJson(self::GAMES.'?per_page=500')->assertStatus(422);
    }

    public function test_free_game_sessions_are_not_capped_and_paid_plans_remain_unlimited(): void
    {
        $this->myWords();
        for ($i = 0; $i < 7; $i++) {
            $this->create()->assertCreated();
        }
        $this->getJson('/api/v1/vocabulary/gamification')->assertJsonPath('data.games.remaining', null)->assertJsonPath('data.games.used_today', 7)
            ->assertJsonPath('data.games.plan', 'FREE')->assertJsonPath('data.games.games_per_day', null);
        $this->assertSame(7, GameSession::query()->count());
        $this->getJson('/api/v1/vocabulary/review/queue')->assertOk();

        $paid = User::factory()->create();
        Subscription::factory()->create(['user_id' => $paid->id]);
        $this->myWords(8, $paid);
        $this->actingAs($paid);
        for ($i = 0; $i < 4; $i++) {
            $this->create()->assertCreated();
        }
        $this->getJson('/api/v1/vocabulary/gamification')->assertJsonPath('data.games.plan', 'PLUS')->assertJsonPath('data.games.remaining', null);
    }

    public function test_answers_have_their_own_rate_limit(): void
    {
        $this->myWords();
        $id = $this->create()->json('data.id');
        RateLimiter::clear('vocab-game');
        $limited = 0;
        for ($i = 0; $i < 95; $i++) {
            $limited += $this->answer($id, 1, 0)->status() === 429 ? 1 : 0;
        }
        $this->assertGreaterThan(0, $limited);
        $this->assertLessThan(95, $limited, 'the global 60/min bucket does not apply to answers');
    }
}
