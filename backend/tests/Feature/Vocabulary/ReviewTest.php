<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\UserWordState;
use App\Models\Subscription;
use App\Models\User;
use App\Models\UserLearningSetting;
use App\Models\UserWord;
use App\Models\VocabReview;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class ReviewTest extends VocabularyTestCase
{
    private const QUEUE = '/api/v1/vocabulary/review/queue';

    private const REVIEWS = '/api/v1/vocabulary/reviews';

    private const PROGRESS = '/api/v1/vocabulary/progress';

    protected function setUp(): void
    {
        parent::setUp();
        // Noon in Vietnam on 2026-12-08.
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
    }

    private function newCard(?User $user = null, array $over = []): UserWord
    {
        return UserWord::factory()->create($over + ['user_id' => ($user ?? $this->learner)->id]);
    }

    private function dueCard(string $dueOn, int $box = 1, array $over = []): UserWord
    {
        return $this->newCard(null, $over + ['state' => UserWordState::LEARNING, 'box' => $box, 'due_on' => $dueOn, 'reps' => 1]);
    }

    private function event(UserWord $w, string $rating = 'GOOD', array $over = []): array
    {
        return $over + ['client_event_id' => (string) Str::ulid(), 'user_word_id' => $w->public_id, 'rating' => $rating];
    }

    private function send(array $events)
    {
        return $this->postJson(self::REVIEWS, ['events' => $events]);
    }

    public function test_guest_is_401(): void
    {
        $this->getJson(self::QUEUE)->assertStatus(401);
        $this->postJson(self::REVIEWS, [])->assertStatus(401);
        $this->getJson(self::PROGRESS)->assertStatus(401);
    }

    public function test_queue_orders_due_by_date_then_new_and_excludes_suspended_and_future(): void
    {
        $this->actingAs($this->learner);
        $late = $this->dueCard('2026-12-08');
        $old = $this->dueCard('2026-12-01');
        $this->dueCard('2026-12-09');
        $this->dueCard('2026-12-01', 1, ['suspended' => true]);
        $new = $this->newCard();
        $deleted = $this->dueCard('2026-12-01');
        $deleted->delete();

        $res = $this->getJson(self::QUEUE)->assertOk()
            ->assertJsonPath('meta.counts.due', 2)->assertJsonPath('meta.counts.new_available', 1)
            ->assertJsonPath('meta.counts.goal', 10)->assertJsonPath('meta.has_more', false);
        $this->assertSame([$old->public_id, $late->public_id, $new->public_id], array_column($res->json('data'), 'user_word_id'));
        $this->assertTrue($res->json('data.2.is_new'));
        $this->assertSame('A custom meaning.', $res->json('data.0.meaning'));
    }

    public function test_queue_interleaves_deterministically_within_one_due_date(): void
    {
        $this->actingAs($this->learner);
        $cards = [];
        for ($i = 0; $i < 6; $i++) {
            $cards[] = $this->dueCard('2026-12-05');
        }
        $a = array_column($this->getJson(self::QUEUE)->json('data'), 'user_word_id');
        $b = array_column($this->getJson(self::QUEUE)->json('data'), 'user_word_id');
        $this->assertSame($a, $b);
        $mods = array_map(fn ($id) => UserWord::query()->where('public_id', $id)->value('id') % 3, $a);
        $sorted = $mods;
        sort($sorted);
        $this->assertSame($sorted, $mods);
        $this->assertCount(6, $a);
    }

    public function test_batch_size_offset_and_continue(): void
    {
        $this->actingAs($this->learner);
        for ($i = 0; $i < 35; $i++) {
            $this->dueCard('2026-12-01');
        }
        $first = $this->getJson(self::QUEUE)->assertOk()->assertJsonPath('meta.has_more', true)->assertJsonPath('meta.next_offset', 30)->assertJsonPath('meta.counts.due', 35);
        $this->assertCount(30, $first->json('data'));
        $rest = $this->getJson(self::QUEUE.'?offset=30')->assertJsonPath('meta.has_more', false);
        $this->assertCount(5, array_filter($rest->json('data'), fn ($c) => ! $c['is_new']));
        $this->getJson(self::QUEUE.'?limit=0')->assertStatus(422);
        $this->getJson(self::QUEUE.'?limit=51')->assertStatus(422);
        $this->getJson(self::QUEUE.'?limit=5')->assertJsonCount(5, 'data');
    }

    public function test_new_card_cap_and_new_today_accounting(): void
    {
        $this->actingAs($this->learner);
        UserLearningSetting::query()->create(['user_id' => $this->learner->id, 'daily_new_cards' => 5]);
        $cards = [];
        for ($i = 0; $i < 8; $i++) {
            $cards[] = $this->newCard();
        }
        $this->getJson(self::QUEUE)->assertJsonPath('meta.counts.new_available', 5)->assertJsonCount(5, 'data');

        $this->send([$this->event($cards[0]), $this->event($cards[1], 'AGAIN')])->assertOk();
        $this->getJson(self::QUEUE)->assertJsonPath('meta.counts.new_today', 2)->assertJsonPath('meta.counts.new_available', 3)
            ->assertJsonPath('meta.counts.reviewed_today', 2)->assertJsonCount(3, 'data');

        // A review of a non-new card does not use the new-card allowance.
        $old = $this->dueCard('2026-12-08');
        $this->send([$this->event($old)])->assertOk();
        $this->getJson(self::QUEUE)->assertJsonPath('meta.counts.new_today', 2)->assertJsonPath('meta.counts.reviewed_today', 3);
    }

    public function test_review_applies_scheduler_and_returns_result(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard();
        $e = $this->event($w, 'EASY', ['latency_ms' => 1200]);
        $this->send([$e])->assertOk()->assertJsonPath('data.0.ok', true)->assertJsonPath('data.0.box', 2)->assertJsonPath('data.0.state', 'LEARNING')
            ->assertJsonPath('data.0.due_on', '2026-12-10')->assertJsonPath('data.0.leech', false)->assertJsonPath('data.0.duplicate', false)
            ->assertJsonPath('data.0.client_event_id', $e['client_event_id'])->assertJsonPath('data.0.user_word_id', $w->public_id);

        $w->refresh();
        $this->assertSame(2, $w->box);
        $this->assertSame(1, $w->reps);
        $this->assertSame('2026-12-10', $w->due_on->toDateString());
        $log = VocabReview::query()->firstOrFail();
        $this->assertSame([0, 2, 'EASY', 'SRS', 1200, true], [$log->box_before, $log->box_after, $log->rating->value, $log->source->value, $log->latency_ms, $log->applied]);
        $this->assertSame('2026-12-08', $log->day_key->toDateString());
    }

    public function test_idempotent_replay_returns_stored_result_without_reapplying(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard();
        $e = $this->event($w, 'GOOD');
        $this->send([$e])->assertOk();
        // Same id, even with a different rating: stored result, state untouched.
        $res = $this->send([$e, array_merge($e, ['rating' => 'AGAIN'])])->assertOk()
            ->assertJsonPath('data.0.duplicate', true)->assertJsonPath('data.0.box', 1)->assertJsonPath('data.1.duplicate', true);
        $this->assertSame($w->public_id, $res->json('data.0.user_word_id'));
        $w->refresh();
        $this->assertSame([1, 1, 0], [$w->box, $w->reps, $w->lapses]);
        $this->assertSame(1, VocabReview::query()->count());
    }

    public function test_again_reviews_spend_shared_hearts_using_server_day_and_reject_every_event_once_exhausted(): void
    {
        $this->actingAs($this->learner);
        DB::table('daily_heart_usages')->insert([
            'user_id' => $this->learner->id, 'usage_date' => '2026-12-08', 'used_count' => 4,
        ]);
        $backdatedAgain = $this->event($this->newCard(), 'AGAIN', [
            'client_reviewed_at' => '2026-12-07T23:59:00+07:00',
        ]);
        $exhaustedAgain = $this->event($this->newCard(), 'AGAIN');
        $correct = $this->event($this->newCard(), 'GOOD');

        $response = $this->send([$backdatedAgain, $exhaustedAgain, $correct])->assertOk()
            ->assertJsonPath('data.0.ok', true)
            ->assertJsonPath('data.1.ok', false)
            ->assertJsonPath('data.1.error.reason', 'hearts_exhausted')
            ->assertJsonPath('data.1.error.hearts.daily_limit', 5)
            ->assertJsonPath('data.1.error.hearts.used_today', 5)
            ->assertJsonPath('data.1.error.hearts.remaining', 0)
            ->assertJsonPath('data.2.ok', false)
            ->assertJsonPath('data.2.error.reason', 'hearts_exhausted');

        $this->assertSame('2026-12-07', VocabReview::query()->where('client_event_id', $backdatedAgain['client_event_id'])->firstOrFail()->day_key->toDateString());
        $this->assertSame(5, (int) DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->where('usage_date', '2026-12-08')->value('used_count'));
        $this->assertDatabaseMissing('daily_heart_usages', ['user_id' => $this->learner->id, 'usage_date' => '2026-12-07']);
        $this->assertSame(1, VocabReview::query()->count(), 'once hearts are exhausted no further event is persisted, whatever its rating');
        $this->assertFalse($response->json('data.1.ok'));

        $replay = $this->send([$backdatedAgain])->assertOk()->assertJsonPath('data.0.ok', true)->assertJsonPath('data.0.duplicate', true);
        $this->assertNotNull($replay->json('data.0.box'));
    }

    public function test_paid_plan_reviews_are_never_blocked_by_hearts(): void
    {
        $paid = User::factory()->create();
        Subscription::factory()->create(['user_id' => $paid->id, 'tier' => 'PLUS']);
        DB::table('daily_heart_usages')->insert(['user_id' => $paid->id, 'usage_date' => '2026-12-08', 'used_count' => 255]);
        $this->actingAs($paid);
        $card = $this->newCard($paid);
        $this->send([$this->event($card, 'AGAIN')])->assertOk()->assertJsonPath('data.0.ok', true);
    }

    public function test_two_sequential_events_on_the_same_word_apply_in_order(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard();
        $res = $this->send([$this->event($w, 'GOOD'), $this->event($w, 'GOOD')])->assertOk();
        $this->assertSame([1, 2], array_column($res->json('data'), 'box'));
        $this->assertSame(2, $w->refresh()->reps);
        $this->assertSame(2, VocabReview::query()->count());
    }

    public function test_client_time_is_accepted_when_plausible_and_clamped_otherwise(): void
    {
        $this->actingAs($this->learner);
        $ok = $this->newCard();
        $old = $this->newCard();
        $future = $this->newCard();
        $good = now()->subHours(5);
        $this->send([
            $this->event($ok, 'GOOD', ['client_reviewed_at' => $good->toIso8601String()]),
            $this->event($old, 'GOOD', ['client_reviewed_at' => now()->subHours(73)->toIso8601String()]),
            $this->event($future, 'GOOD', ['client_reviewed_at' => now()->addMinutes(10)->toIso8601String()]),
        ])->assertOk();

        $at = fn (UserWord $w) => VocabReview::query()->where('user_word_id', $w->id)->first();
        $this->assertSame($good->timestamp, $at($ok)->reviewed_at->timestamp);
        $this->assertSame(now()->timestamp, $at($old)->reviewed_at->timestamp);
        $this->assertSame(now()->timestamp, $at($future)->reviewed_at->timestamp);
        $this->assertNotNull($at($old)->client_reviewed_at, 'the raw client time is kept');
    }

    public function test_client_time_earlier_than_last_review_is_clamped(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard(null, ['last_reviewed_at' => now()->subHour()]);
        $this->send([$this->event($w, 'GOOD', ['client_reviewed_at' => now()->subHours(2)->toIso8601String()])])->assertOk();
        $this->assertSame(now()->timestamp, VocabReview::query()->first()->reviewed_at->timestamp);
    }

    public function test_client_time_decides_the_local_day_across_midnight(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard();
        // 23:59 on the 7th in Vietnam, sent at noon on the 8th: day_key is the 7th, due the 8th.
        $this->send([$this->event($w, 'GOOD', ['client_reviewed_at' => '2026-12-07T23:59:00+07:00'])])->assertOk()->assertJsonPath('data.0.due_on', '2026-12-08');
        $this->assertSame('2026-12-07', VocabReview::query()->first()->day_key->toDateString());
        $this->travelTo(CarbonImmutable::parse('2026-12-09 00:01', 'Asia/Ho_Chi_Minh'));
        $w2 = $this->newCard();
        $this->send([$this->event($w2, 'GOOD')])->assertOk()->assertJsonPath('data.0.due_on', '2026-12-10');
    }

    public function test_bad_events_are_rejected_individually(): void
    {
        $this->actingAs($this->learner);
        $mine = $this->newCard();
        $other = $this->newCard(User::factory()->create());
        $gone = $this->newCard();
        $gone->delete();
        $unknown = ['client_event_id' => (string) Str::ulid(), 'user_word_id' => str_repeat('A', 26), 'rating' => 'GOOD'];

        $res = $this->send([$this->event($other), $this->event($gone), $unknown, $this->event($mine)])->assertOk();
        foreach ([0, 1, 2] as $i) {
            $res->assertJsonPath("data.$i.ok", false)->assertJsonPath("data.$i.error.reason", 'unknown_word');
        }
        $this->assertSame($res->json('data.0.error'), $res->json('data.2.error'), 'foreign and unknown look the same');
        $res->assertJsonPath('data.3.ok', true);
        $this->assertSame(1, VocabReview::query()->count());
        $this->assertSame(0, $other->refresh()->reps);
    }

    public function test_validation_errors(): void
    {
        $this->actingAs($this->learner);
        $w = $this->newCard();
        $this->postJson(self::REVIEWS, [])->assertStatus(422)->assertJsonValidationErrors('events');
        $this->postJson(self::REVIEWS, ['events' => []])->assertStatus(422);
        $this->send([$this->event($w, 'MAYBE')])->assertStatus(422)->assertJsonValidationErrors('events.0.rating');
        $this->send([$this->event($w, 'GOOD', ['client_event_id' => 'not-a-ulid'])])->assertStatus(422)->assertJsonValidationErrors('events.0.client_event_id');
        $this->send([$this->event($w, 'GOOD', ['latency_ms' => -1])])->assertStatus(422);
        $this->send(array_map(fn () => $this->event($w), range(1, 101)))->assertStatus(422);
        $this->send(array_map(fn () => $this->event($w), range(1, 100)))->assertOk();
        $this->assertSame(0, VocabReview::query()->where('rating', 'MAYBE')->count());
    }

    public function test_leech_is_flagged_and_can_be_unflagged_or_suspended_via_patch(): void
    {
        $this->actingAs($this->learner);
        $w = $this->dueCard('2026-12-08', 3, ['lapses' => 4]);
        $this->send([$this->event($w, 'AGAIN')])->assertOk()->assertJsonPath('data.0.leech', true);
        $url = '/api/v1/vocabulary/my-words/'.$w->public_id;
        $this->getJson('/api/v1/vocabulary/my-words?state=LEARNING')->assertJsonPath('data.0.leech', true)->assertJsonPath('counts.leech', 1);

        $this->patchJson($url, ['leech' => true])->assertStatus(422);
        $this->patchJson($url, ['suspended' => true])->assertOk()->assertJsonPath('data.suspended', true)->assertJsonPath('data.leech', true);
        $this->getJson(self::QUEUE)->assertJsonPath('meta.counts.due', 0);
        $this->patchJson($url, ['suspended' => false, 'leech' => false])->assertOk()->assertJsonPath('data.leech', false)->assertJsonPath('data.suspended', false);
        $this->patchJson($url, ['suspended' => 'maybe'])->assertStatus(422);
    }

    public function test_cannot_patch_another_users_word(): void
    {
        $other = $this->newCard(User::factory()->create());
        $this->actingAs($this->learner);
        $this->patchJson('/api/v1/vocabulary/my-words/'.$other->public_id, ['suspended' => true])->assertStatus(404);
        $this->assertFalse($other->refresh()->suspended);
    }

    public function test_queue_and_progress_show_only_own_data(): void
    {
        $other = User::factory()->create();
        $this->newCard($other);
        $this->actingAs($this->learner);
        $this->getJson(self::QUEUE)->assertJsonCount(0, 'data')->assertJsonPath('meta.counts.new_available', 0);
        $this->getJson(self::PROGRESS)->assertJsonPath('data.words.total', 0);
    }

    public function test_progress_numbers(): void
    {
        $this->actingAs($this->learner);
        $a = $this->newCard();
        $b = $this->newCard();
        $this->dueCard('2026-12-06');
        $this->dueCard('2026-12-10');
        $leech = $this->dueCard('2026-12-08', 1, ['leech' => true, 'suspended' => true]);
        $this->newCard(); // a third new card keeps the goal open
        $this->send([$this->event($a, 'GOOD'), $this->event($b, 'AGAIN')])->assertOk();
        // History on an earlier day.
        VocabReview::factory()->create(['user_word_id' => $a->id, 'user_id' => $this->learner->id, 'rating' => 'EASY', 'day_key' => '2026-12-05']);

        $d = $this->getJson(self::PROGRESS)->assertOk()->json('data');
        $this->assertSame('2026-12-08', $d['today']);
        $this->assertSame(6, $d['words']['total']);
        $this->assertSame(6, $d['words']['LEARNING'] + $d['words']['NEW'] + $d['words']['REVIEWING'] + $d['words']['MASTERED']);
        $this->assertSame(1, $d['words']['leech']);
        $this->assertSame(1, $d['words']['suspended']);
        $this->assertSame(1, $d['due_today']);
        $this->assertSame(2, $d['goal']['reviewed_today']);
        $this->assertSame(2, $d['goal']['new_today']);
        $this->assertFalse($d['goal']['met_today']);
        $this->assertCount(14, $d['last_14_days']);
        $this->assertSame(['2026-12-08', 2, 0.5], array_values($d['last_14_days'][13]));
        $this->assertEquals(['2026-12-05', 1, 1.0], array_values($d['last_14_days'][10]));
        $this->assertSame(0.6667, $d['accuracy_14d']);
        $this->assertCount(7, $d['forecast_7d']);
        $this->assertSame(['2026-12-08', 1], array_values($d['forecast_7d'][0]));
        $this->assertSame(['2026-12-10', 1], array_values($d['forecast_7d'][2]));
        $this->assertArrayHasKey('current', $d['streak']);
        $this->assertArrayHasKey('longest', $d['streak']);
        unset($leech);
    }

    public function test_goal_met_when_new_target_reached(): void
    {
        $this->actingAs($this->learner);
        UserLearningSetting::query()->create(['user_id' => $this->learner->id, 'daily_new_cards' => 5]);
        $events = [];
        for ($i = 0; $i < 5; $i++) {
            $events[] = $this->event($this->newCard());
        }
        $this->newCard();
        $this->send($events)->assertOk();
        $this->getJson(self::PROGRESS)->assertJsonPath('data.goal.met_today', true)->assertJsonPath('data.goal.new_today', 5);
    }

    public function test_account_overview_carries_the_vocabulary_block(): void
    {
        $this->actingAs($this->learner);
        $this->dueCard('2026-12-07');
        $this->newCard();
        $this->getJson('/api/v1/account/overview')->assertOk()
            ->assertJsonPath('data.vocabulary', ['due_today' => 1, 'new' => 1, 'learning' => 1, 'reviewing' => 0, 'mastered' => 0, 'total' => 2]);
    }

    public function test_reviews_route_uses_the_vocab_review_limiter(): void
    {
        $route = app('router')->getRoutes()->match(Request::create(self::REVIEWS, 'POST'));
        $this->assertContains('throttle:vocab-review', $route->gatherMiddleware());
        $this->assertNotNull(RateLimiter::limiter('vocab-review'));
    }

    public function test_review_log_rows_cannot_be_updated(): void
    {
        $this->actingAs($this->learner);
        $this->send([$this->event($this->newCard())])->assertOk();
        $row = VocabReview::query()->first();
        $row->rating = 'AGAIN';
        $this->assertFalse($row->save());
        $this->assertSame('GOOD', $row->fresh()->rating->value);
    }
}
