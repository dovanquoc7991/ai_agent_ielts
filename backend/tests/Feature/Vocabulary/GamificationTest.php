<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\UserWordState;
use App\Enums\XpEventType;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Models\XpLedgerEntry;
use App\Services\Gamification\XpService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** VT-3 XP ledger: idempotency, caps, levels, review wiring, daily goal bonus, summary endpoints. */
class GamificationTest extends VocabularyTestCase
{
    private const REVIEWS = '/api/v1/vocabulary/reviews';

    private const GAMIFICATION = '/api/v1/vocabulary/gamification';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->actingAs($this->learner);
    }

    private function day(string $d = '2026-12-08'): CarbonImmutable
    {
        return CarbonImmutable::parse($d, 'Asia/Ho_Chi_Minh');
    }

    private function dueCard(): UserWord
    {
        return UserWord::factory()->create(['user_id' => $this->learner->id, 'state' => UserWordState::LEARNING, 'box' => 1, 'due_on' => '2026-12-01', 'reps' => 1]);
    }

    private function review(UserWord $w, ?string $eventId = null)
    {
        return $this->postJson(self::REVIEWS, ['events' => [['client_event_id' => $eventId ?? (string) Str::ulid(), 'user_word_id' => $w->public_id, 'rating' => 'GOOD']]]);
    }

    public function test_levels_follow_the_configured_thresholds(): void
    {
        foreach ([[0, 1], [99, 1], [100, 2], [299, 2], [300, 3], [600, 4], [1000, 5], [10 ** 9, 50]] as [$xp, $level]) {
            $this->assertSame($level, XpService::levelFor($xp), "xp $xp");
        }
        config(['vocabulary.xp.level_step' => 50, 'vocabulary.xp.max_level' => 3]);
        $this->assertSame(3, XpService::levelFor(10000));
        $this->assertSame(2, XpService::levelFor(50));
    }

    public function test_award_is_idempotent_capped_and_updates_the_summaries(): void
    {
        $xp = app(XpService::class);
        $this->assertSame(5, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', 5, 'game:a', $this->day(), ['game_rounds' => 3]));
        $this->assertSame(0, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', 5, 'game:a', $this->day(), ['game_rounds' => 3]), 'same key pays nothing');
        $this->assertSame(1, XpLedgerEntry::query()->count());
        $row = DB::table('daily_activity')->first();
        $this->assertSame([5, 3], [(int) $row->xp, (int) $row->game_rounds], 'counters of a duplicate are not added');

        config(['vocabulary.xp.game_daily_cap' => 8]);
        $this->assertSame(3, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', 10, 'game:b', $this->day()), 'only what is left of the cap');
        $this->assertSame(0, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', 10, 'game:c', $this->day()), 'cap reached');
        $this->assertSame(2, XpLedgerEntry::query()->count(), 'no zero rows');
        $this->assertSame(8, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', 8, 'game:d', $this->day('2026-12-09')), 'the cap is per local day');

        $this->assertSame(16, (int) DB::table('user_gamification')->where('user_id', $this->learner->id)->value('xp_total'));
        $this->assertSame(0, XpLedgerEntry::query()->where('delta', '<=', 0)->count());
        $this->assertSame(0, $xp->award($this->learner, XpEventType::GAME_ROUND, 'ref', -5, 'game:neg', $this->day('2026-12-10')), 'never negative');
        $this->assertSame(16, $xp->levelInfo($this->learner)['xp_total']);
    }

    public function test_level_up_is_written_with_the_total(): void
    {
        app(XpService::class)->award($this->learner, XpEventType::GAME_ROUND, 'r', 150, 'game:big', $this->day());
        config(['vocabulary.xp.game_daily_cap' => 1000]);
        app(XpService::class)->award($this->learner, XpEventType::GAME_ROUND, 'r', 150, 'game:big2', $this->day());
        $this->assertSame(2, (int) DB::table('user_gamification')->value('level'));
        $this->getJson(self::GAMIFICATION)->assertOk()->assertJsonPath('data.level', 2)->assertJsonPath('data.xp_to_next', 300 - 250);
    }

    public function test_review_awards_xp_once_and_replay_is_idempotent(): void
    {
        UserWord::factory()->count(12)->create(['user_id' => $this->learner->id]); // unmet goal: no bonus in this test
        $a = $this->dueCard();
        $eventId = (string) Str::ulid();
        $this->review($a, $eventId)->assertOk()->assertJsonPath('data.0.duplicate', false);
        $this->review($a, $eventId)->assertOk()->assertJsonPath('data.0.duplicate', true);
        $this->review($a, $eventId)->assertOk();

        $ledger = XpLedgerEntry::query()->get();
        $this->assertCount(1, $ledger);
        $this->assertSame('review:'.$eventId, $ledger[0]->dedupe_key);
        $this->assertSame(XpEventType::REVIEW, $ledger[0]->event_type);
        $this->assertSame(1, $ledger[0]->delta);
        $this->assertSame(1, (int) DB::table('daily_activity')->value('reviews'));
        $this->assertSame(1, VocabReview::query()->count());
    }

    public function test_review_xp_respects_the_daily_cap_but_every_review_counts(): void
    {
        config(['vocabulary.xp.review_daily_cap' => 2]);
        UserWord::factory()->count(12)->create(['user_id' => $this->learner->id]); // unmet goal: no bonus in this test
        foreach ([1, 2, 3] as $i) {
            $this->review($this->dueCard())->assertOk()->assertJsonPath('data.0.ok', true);
        }
        $this->assertSame(2, (int) XpLedgerEntry::query()->sum('delta'));
        $this->assertSame(3, (int) DB::table('daily_activity')->value('reviews'));
        $this->getJson(self::GAMIFICATION)->assertJsonPath('data.today.caps.review.earned', 2)->assertJsonPath('data.today.caps.review.cap', 2);
    }

    public function test_daily_goal_bonus_is_paid_once_and_goal_met_is_stored(): void
    {
        // One NEW card: reviewing it reaches "no new card left and something reviewed" (the VT-2 rule).
        $new = UserWord::factory()->create(['user_id' => $this->learner->id]);
        $due = $this->dueCard();
        $this->review($new)->assertOk();
        $this->assertSame(1, (int) DB::table('daily_activity')->value('goal_met'));
        $this->review($due)->assertOk();

        $bonus = XpLedgerEntry::query()->where('event_type', 'DAILY_GOAL')->get();
        $this->assertCount(1, $bonus);
        $this->assertSame(10, $bonus[0]->delta);
        $this->assertSame('goal:2026-12-08', $bonus[0]->dedupe_key);
        $this->assertSame(12, (int) DB::table('user_gamification')->value('xp_total'), '2 reviews + one bonus');
        $this->assertSame(12, (int) DB::table('daily_activity')->value('xp'));

        $progress = $this->getJson('/api/v1/vocabulary/progress')->assertOk();
        $progress->assertJsonPath('data.goal.met_today', true)->assertJsonPath('data.xp.xp_total', 12)->assertJsonPath('data.xp.level', 1)
            ->assertJsonPath('data.xp.xp_to_next', 88)->assertJsonPath('data.xp.today', 12);
    }

    public function test_goal_not_met_pays_no_bonus_and_does_not_mark_the_day(): void
    {
        UserWord::factory()->count(12)->create(['user_id' => $this->learner->id]); // 12 new cards, goal 10
        $this->review(UserWord::query()->first())->assertOk();
        $this->assertSame(0, (int) DB::table('daily_activity')->value('goal_met'));
        $this->assertSame(0, XpLedgerEntry::query()->where('event_type', 'DAILY_GOAL')->count());
    }

    public function test_gamification_summary_shape_and_own_data_only(): void
    {
        $this->getJson(self::GAMIFICATION)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.xp_total', 0)->assertJsonPath('data.level', 1)->assertJsonPath('data.xp_to_next', 100)
            ->assertJsonPath('data.today.date', '2026-12-08')->assertJsonPath('data.today.goal_met', false)
            ->assertJsonPath('data.today.caps.game.cap', 100)
            ->assertJsonPath('data.streak', ['current' => 0, 'longest' => 0, 'freezes_available' => 0])
            ->assertJsonPath('data.games.games_per_day', null)->assertJsonPath('data.games.remaining', null);

        $this->review($this->dueCard())->assertOk();
        $other = User::factory()->create();
        $this->actingAs($other);
        $this->getJson(self::GAMIFICATION)->assertJsonPath('data.xp_total', 0)->assertJsonPath('data.today.reviews', 0);
    }
}
