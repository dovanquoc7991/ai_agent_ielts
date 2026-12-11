<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\UserWordState;
use App\Models\SpellItem;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Models\XpLedgerEntry;
use Carbon\CarbonImmutable;
use Database\Seeders\SpellPoolSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** VT-5: badges, daily quests (idempotent, no penalties) and the extra analytics of GET /vocabulary/progress. */
class AchievementsTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/achievements';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->actingAs($this->learner);
        config(['vocabulary.plans.FREE.lab_sessions_per_day' => null, 'vocabulary.plans.FREE.games_per_day' => null]);
    }

    private function cards(int $n, ?User $user = null): array
    {
        return UserWord::factory()->count($n)->create(['user_id' => ($user ?? $this->learner)->id, 'state' => UserWordState::LEARNING, 'box' => 1, 'due_on' => '2026-12-08', 'reps' => 1])->all();
    }

    private function events(array $cards, string $rating = 'GOOD'): array
    {
        return array_map(fn ($w) => ['client_event_id' => (string) Str::ulid(), 'user_word_id' => $w->public_id, 'rating' => $rating], $cards);
    }

    private function quest(string $key): array
    {
        return collect($this->getJson(self::URL)->json('data.quests.items'))->firstWhere('key', $key);
    }

    private function badge(string $key): array
    {
        return collect($this->getJson(self::URL)->json('data.badges'))->firstWhere('key', $key);
    }

    public function test_guest_is_401_and_the_initial_state_has_everything_locked(): void
    {
        $this->app['auth']->forgetGuards();
        $this->getJson(self::URL)->assertStatus(401);

        $this->actingAs($this->learner);
        $res = $this->getJson(self::URL)->assertOk()->assertJsonPath('data.quests.date', '2026-12-08')->assertJsonCount(8, 'data.badges')->assertJsonCount(3, 'data.quests.items');
        $this->assertLessThanOrEqual(8, count(config('vocabulary.achievements.badges')));
        $this->assertLessThanOrEqual(8, count(config('vocabulary.achievements.quests')));
        foreach ($res->json('data.badges') as $b) {
            $this->assertFalse($b['earned']);
            $this->assertNull($b['awarded_at']);
            $this->assertSame(0, $b['progress']);
        }
        foreach ($res->json('data.quests.items') as $q) {
            $this->assertSame([0, false], [$q['progress'], $q['completed']]);
        }
        $this->assertStringContainsString('no-store', (string) $this->getJson(self::URL)->headers->get('Cache-Control'));
    }

    public function test_review_quest_progresses_completes_once_pays_once_and_replay_changes_nothing(): void
    {
        $events = $this->events($this->cards(10));
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => array_slice($events, 0, 4)])->assertOk();
        $this->assertSame([4, false], [$this->quest('review_10')['progress'], $this->quest('review_10')['completed']]);

        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $events])->assertOk(); // first 4 are replays
        $q = $this->quest('review_10');
        $this->assertSame([10, true], [$q['progress'], $q['completed']]);
        $this->assertNotNull($q['completed_at']);
        $this->assertSame(1, XpLedgerEntry::query()->where('user_id', $this->learner->id)->where('dedupe_key', 'quest:review_10:2026-12-08')->count());
        $this->assertSame(10, (int) XpLedgerEntry::query()->where('dedupe_key', 'quest:review_10:2026-12-08')->value('delta'));
        $xp = (int) DB::table('user_gamification')->where('user_id', $this->learner->id)->value('xp_total');

        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $events])->assertOk(); // full replay
        $this->assertSame(10, $this->quest('review_10')['progress']);
        $this->assertSame($xp, (int) DB::table('user_gamification')->where('user_id', $this->learner->id)->value('xp_total'));
        $this->assertSame(1, DB::table('user_quests')->where('user_id', $this->learner->id)->where('quest_key', 'review_10')->count());

        // More reviews never push progress past the target or pay again.
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(2))])->assertOk();
        $this->assertSame(10, $this->quest('review_10')['progress']);
        $this->assertSame(1, XpLedgerEntry::query()->where('event_type', 'QUEST')->count());
    }

    public function test_quests_restart_each_local_day_and_pay_again_with_a_new_key(): void
    {
        config(['vocabulary.achievements.quests.review_10.target' => 2]);
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(2))])->assertOk();
        $this->assertTrue($this->quest('review_10')['completed']);

        $this->travelTo(CarbonImmutable::parse('2026-12-09 12:00', 'Asia/Ho_Chi_Minh'));
        $this->assertSame([0, false], [$this->quest('review_10')['progress'], $this->quest('review_10')['completed']]);
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(2))])->assertOk();
        $this->assertTrue($this->quest('review_10')['completed']);
        $this->assertSame(2, XpLedgerEntry::query()->where('event_type', 'QUEST')->count());
        // Yesterday's completion is never taken away.
        $this->assertSame(2, DB::table('user_quests')->where('user_id', $this->learner->id)->whereNotNull('completed_at')->count());
    }

    public function test_first_review_badge_is_awarded_once_and_stays(): void
    {
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(1))])->assertOk();
        $b = $this->badge('first_review');
        $this->assertTrue($b['earned']);
        $this->assertNotNull($b['awarded_at']);
        $at = $b['awarded_at'];

        $this->travelTo(now()->addDay());
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(1))])->assertOk();
        $this->assertSame($at, $this->badge('first_review')['awarded_at']);
        $this->assertSame(1, DB::table('user_badges')->where('user_id', $this->learner->id)->where('badge_key', 'first_review')->count());
        $this->assertFalse($this->badge('words_50')['earned']);
    }

    public function test_game_and_spelling_finish_complete_quests_and_award_badges_idempotently(): void
    {
        $this->seed(SpellPoolSeeder::class);
        foreach (range(1, 8) as $i) {
            UserWord::factory()->create(['user_id' => $this->learner->id, 'term' => "lexeme$i", 'term_key' => "lexeme$i", 'pos' => 'noun', 'meaning' => "Meaning $i.", 'example' => "We use the lexeme$i in a sentence."]);
        }
        $game = $this->postJson('/api/v1/vocabulary/games', ['game' => 'MULTIPLE_CHOICE', 'source_kind' => 'MY_WORDS'])->assertCreated()->json('data.id');
        // Finishing with nothing answered earns nothing.
        $empty = $this->postJson('/api/v1/vocabulary/games', ['game' => 'MULTIPLE_CHOICE', 'source_kind' => 'MY_WORDS'])->json('data.id');
        $this->postJson("/api/v1/vocabulary/games/$empty/finish")->assertOk();
        $this->assertSame(0, $this->quest('play_game')['progress']);

        $this->postJson("/api/v1/vocabulary/games/$game/answer", ['position' => 1, 'response' => 0])->assertOk();
        $this->postJson("/api/v1/vocabulary/games/$game/finish")->assertOk();
        $this->postJson("/api/v1/vocabulary/games/$game/finish")->assertOk();
        $this->assertSame([1, true], [$this->quest('play_game')['progress'], $this->quest('play_game')['completed']]);
        $this->assertTrue($this->badge('first_game')['earned']);
        $this->assertSame(1, XpLedgerEntry::query()->where('dedupe_key', 'quest:play_game:2026-12-08')->count());

        $id = $this->postJson('/api/v1/vocabulary/spelling/sessions', ['category' => 'ALPHABET', 'level' => 2, 'accent' => 'en-GB', 'item_count' => 5])->json('data.id');
        $key = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', 1)->firstOrFail()->answer_key['canonical'];
        $this->postJson("/api/v1/vocabulary/spelling/sessions/$id/answer", ['position' => 1, 'answer' => $key])->assertOk();
        $this->postJson("/api/v1/vocabulary/spelling/sessions/$id/finish")->assertOk();
        $this->postJson("/api/v1/vocabulary/spelling/sessions/$id/finish")->assertOk();
        $this->assertSame([1, true], [$this->quest('spelling_session')['progress'], $this->quest('spelling_session')['completed']]);
        $this->assertTrue($this->badge('first_lab')['earned']);
        $this->assertFalse($this->badge('lab_100_correct')['earned']);
        $this->assertSame(1, $this->badge('lab_100_correct')['progress']);
        $this->assertSame(2, XpLedgerEntry::query()->where('event_type', 'QUEST')->count());
    }

    public function test_one_learner_cannot_see_or_advance_another_learners_achievements(): void
    {
        $other = User::factory()->create(['password' => self::PASSWORD]);
        $this->postJson('/api/v1/vocabulary/reviews', ['events' => $this->events($this->cards(1, $other))])->assertOk()
            ->assertJsonPath('data.0.ok', false);
        $this->assertFalse($this->badge('first_review')['earned']);
        $this->assertSame(0, DB::table('user_badges')->count());
    }

    public function test_progress_adds_retention_words_learned_and_lab_accuracy(): void
    {
        $this->seed(SpellPoolSeeder::class);
        $mk = function (string $day, int $boxBefore, string $rating, ?UserWord $w = null) {
            $w ??= UserWord::factory()->create(['user_id' => $this->learner->id]);

            return VocabReview::factory()->create(['user_word_id' => $w->id, 'user_id' => $this->learner->id, 'box_before' => $boxBefore, 'rating' => $rating, 'day_key' => $day]);
        };
        $mk('2026-12-08', 3, 'GOOD');
        $mk('2026-12-07', 4, 'EASY');
        $mk('2026-12-06', 5, 'AGAIN');
        $mk('2026-12-06', 1, 'AGAIN');        // box below the minimum: not counted
        $mk('2026-10-01', 3, 'AGAIN');        // outside the 30 day window
        $old = $mk('2026-11-01', 1, 'GOOD')->userWord ?? UserWord::query()->latest('id')->first();
        $mk('2026-12-08', 2, 'GOOD', $old);   // not a first review: not "learned this week"

        $p = $this->getJson('/api/v1/vocabulary/progress')->assertOk()
            ->assertJsonPath('data.retention.reviews', 3)->assertJsonPath('data.retention.days', 30)->assertJsonPath('data.retention.min_box', 3);
        $this->assertEqualsWithDelta(0.6667, $p->json('data.retention.rate'), 0.0001);
        // Learned this week: the three first reviews on 12-08/07/06 and the box-1 one on 12-06 (4 words); the others are older.
        $this->assertSame(4, $p->json('data.words_learned_7d'));
        $this->assertSame([], $p->json('data.lab_accuracy_30d'));

        $id = $this->postJson('/api/v1/vocabulary/spelling/sessions', ['category' => 'ALPHABET', 'level' => 2, 'accent' => 'en-GB', 'item_count' => 5])->json('data.id');
        foreach (range(1, 4) as $pos) {
            $key = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', $pos)->firstOrFail()->answer_key['canonical'];
            $this->postJson("/api/v1/vocabulary/spelling/sessions/$id/answer", ['position' => $pos, 'answer' => $pos <= 3 ? $key : 'WRONG'])->assertOk();
        }
        $this->postJson("/api/v1/vocabulary/spelling/sessions/$id/finish")->assertOk();
        $this->getJson('/api/v1/vocabulary/progress')->assertJsonPath('data.lab_accuracy_30d', [['category' => 'ALPHABET', 'answered' => 4, 'correct' => 3, 'accuracy' => 0.75]]);

        // A learner with no data gets nulls and zeros, not errors.
        $this->actingAs(User::factory()->create(['password' => self::PASSWORD]));
        $this->getJson('/api/v1/vocabulary/progress')->assertJsonPath('data.retention.rate', null)->assertJsonPath('data.words_learned_7d', 0)
            ->assertJsonPath('data.lab_accuracy_30d', []);
    }
}
