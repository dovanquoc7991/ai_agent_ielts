<?php

namespace Tests\Feature\Vocabulary;

use App\Models\SpellConfusion;
use App\Models\SpellConfusionStat;
use App\Models\SpellItem;
use App\Models\SpellSession;
use App\Models\Subscription;
use App\Models\User;
use App\Models\XpLedgerEntry;
use Carbon\CarbonImmutable;
use Database\Seeders\SpellPoolSeeder;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/** VT-4 Listening Spelling and Numbers Lab: create, answer once, finish all-or-nothing, limits, expiry, ownership, key secrecy. */
class SpellingTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/spelling/sessions';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->seed(SpellPoolSeeder::class);
        $this->actingAs($this->learner);
    }

    private function start(array $over = [])
    {
        return $this->postJson(self::URL, $over + ['category' => 'ALPHABET', 'level' => 2, 'accent' => 'en-GB', 'item_count' => 5]);
    }

    private function key(string $id, int $position): array
    {
        return SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', $position)->firstOrFail()->answer_key;
    }

    private function answer(string $id, int $pos, string $answer, array $over = [])
    {
        return $this->postJson(self::URL."/$id/answer", $over + ['position' => $pos, 'answer' => $answer, 'plays' => 2, 'response_ms' => 1500]);
    }

    public function test_create_returns_script_and_utterances_but_never_the_key(): void
    {
        $res = $this->start()->assertCreated()->assertJsonPath('data.mode', 'TRAINING')->assertJsonPath('data.status', 'ACTIVE')
            ->assertJsonPath('data.audio.kind', 'synth')->assertJsonCount(5, 'data.items')->assertJsonPath('data.items.0.input_hint', 'letters')
            ->assertJsonPath('data.items.0.max_plays', null)->assertJsonPath('data.items.0.script.v', 1);
        $id = $res->json('data.id');
        $first = $res->json('data.items.0');
        $this->assertNotEmpty($first['utterances']);
        $this->assertArrayHasKey('pause_ms', $first['utterances'][0]);
        $this->assertSame('en-GB', $first['script']['locale']);

        $body = $res->getContent();
        foreach (['answer_key', 'canonical', 'variants', 'distractors', 'accepted'] as $word) {
            $this->assertStringNotContainsString($word, $body);
        }
        $this->getJson(self::URL."/$id")->assertOk()->assertJsonMissingPath('data.items.0.answer_key')->assertJsonMissingPath('data.items.0.result');
        $this->assertStringNotContainsString('canonical', $this->getJson(self::URL."/$id")->getContent());
        $this->getJson(self::URL)->assertOk()->assertJsonMissingPath('data.0.items');
        $this->assertSame(5, SpellItem::query()->count());
    }

    public function test_every_category_can_be_started(): void
    {
        foreach (['ALPHABET', 'NAME', 'PHONE', 'ADDRESS'] as $category) {
            foreach (['en-GB', 'en-AU', 'en-US'] as $accent) {
                $this->start(['category' => $category, 'accent' => $accent, 'level' => 5, 'item_count' => 10])->assertCreated()->assertJsonCount(10, 'data.items');
                RateLimiter::clear('spell-write');
                config(['vocabulary.plans.FREE.lab_sessions_per_day' => null]);
            }
        }
    }

    public function test_validation(): void
    {
        foreach ([['category' => 'NOPE'], ['category' => 'STREET'], ['level' => 0], ['level' => 6], ['accent' => 'fr-FR'], ['item_count' => 4], ['item_count' => 21], ['mode' => 'X']] as $bad) {
            $this->start($bad)->assertStatus(422);
        }
        $this->postJson(self::URL, [])->assertStatus(422)->assertJsonValidationErrors(['category', 'level', 'accent']);
        $this->assertSame(0, SpellSession::query()->count());
    }

    public function test_default_item_count_and_guest_refused(): void
    {
        $this->postJson(self::URL, ['category' => 'PHONE', 'level' => 1, 'accent' => 'en-US'])->assertCreated()->assertJsonPath('data.item_count', 10);
        auth()->guard('web')->logout();
        $this->app['auth']->forgetGuards();
        $this->getJson(self::URL)->assertStatus(401);
    }

    public function test_answer_reveals_key_diff_and_is_idempotent(): void
    {
        $id = $this->start()->json('data.id');
        $key = $this->key($id, 1)['canonical'];

        $this->answer($id, 1, strtolower($key))->assertOk()->assertJsonPath('data.correct', true)->assertJsonPath('data.expected', $key)
            ->assertJsonPath('data.duplicate', false)->assertJsonPath('data.explanation', null)->assertJsonPath('data.diff.0.op', 'match');

        $wrong = $this->answer($id, 2, 'ZZZZZ')->assertOk()->assertJsonPath('data.correct', false)->assertJsonPath('data.expected', $this->key($id, 2)['canonical']);
        $this->assertNotEmpty($wrong->json('data.diff'));
        $this->assertNotNull($wrong->json('data.explanation'));
        $this->assertIsArray($wrong->json('data.error_tags'));

        // Re-send (even with another answer) returns the stored result.
        $this->answer($id, 1, 'ZZZZZ')->assertOk()->assertJsonPath('data.correct', true)->assertJsonPath('data.duplicate', true);
        $this->assertSame(strtolower($key), SpellItem::query()->where('position', 1)->first()->answer_given);
        $this->assertSame(2, SpellItem::query()->where('position', 1)->first()->plays);

        $this->getJson(self::URL."/$id")->assertJsonPath('data.items.0.answered', true)->assertJsonPath('data.items.0.result.correct', true)
            ->assertJsonPath('data.items.2.answered', false)->assertJsonMissingPath('data.items.2.result');
    }

    public function test_zero_hearts_block_session_start_and_every_answer_but_keep_stored_answers_idempotent(): void
    {
        $id = $this->start()->assertCreated()->json('data.id');
        $canonical = $this->key($id, 1)['canonical'];
        $this->answer($id, 1, $canonical)->assertOk()->assertJsonPath('data.correct', true);

        DB::table('daily_heart_usages')->insert([
            'user_id' => $this->learner->id, 'usage_date' => '2026-12-08', 'used_count' => 5,
        ]);
        $this->start()->assertForbidden()->assertJsonPath('reason', 'hearts_exhausted')->assertJsonPath('hearts.remaining', 0);

        $canonical2 = $this->key($id, 2)['canonical'];
        $wrong = $canonical2 === 'ZZZZZ' ? 'YYYYY' : 'ZZZZZ';
        foreach ([$wrong, $canonical2] as $given) {
            $this->answer($id, 2, $given)->assertForbidden()
                ->assertJsonPath('reason', 'hearts_exhausted')
                ->assertJsonPath('hearts.daily_limit', 5)
                ->assertJsonPath('hearts.used_today', 5)
                ->assertJsonPath('hearts.remaining', 0);
        }
        $item = SpellItem::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', 2)->firstOrFail();
        $this->assertNull($item->is_correct);
        $this->assertNull($item->answer_given);
        $this->assertSame(5, (int) DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->where('usage_date', '2026-12-08')->value('used_count'));

        $this->answer($id, 1, $canonical)->assertOk()->assertJsonPath('data.correct', true);
    }

    public function test_paid_plan_is_never_blocked_by_hearts(): void
    {
        $paid = User::factory()->create();
        Subscription::factory()->create(['user_id' => $paid->id, 'tier' => 'PLUS']);
        DB::table('daily_heart_usages')->insert(['user_id' => $paid->id, 'usage_date' => '2026-12-08', 'used_count' => 255]);
        $this->actingAs($paid);
        $this->start()->assertCreated();
    }

    public function test_unknown_position_and_bad_input_are_rejected(): void
    {
        $id = $this->start()->json('data.id');
        $this->answer($id, 99, 'ABC')->assertStatus(422)->assertJsonPath('reason', 'unknown_item');
        $this->answer($id, 0, 'ABC')->assertStatus(422);
        $this->answer($id, 1, str_repeat('A', 121))->assertStatus(422);
        $this->postJson(self::URL."/$id/answer", ['position' => 1])->assertStatus(422);
        $this->answer($id, 1, 'ABC', ['plays' => -1])->assertStatus(422);
        $this->assertSame(0, SpellItem::query()->whereNotNull('is_correct')->count());
    }

    public function test_finish_reports_hints_time_and_best_streak_and_stats_list_the_games(): void
    {
        $id = $this->start(['item_count' => 5])->json('data.id');
        $this->answer($id, 1, $this->key($id, 1)['canonical'], ['assisted' => true, 'response_ms' => 1000]);
        $this->answer($id, 2, $this->key($id, 2)['canonical'], ['response_ms' => 3000]);
        $this->answer($id, 3, 'zzz', ['response_ms' => 2000]);
        $this->answer($id, 4, $this->key($id, 4)['canonical'], ['response_ms' => 2000]);

        $this->postJson(self::URL."/$id/finish")->assertOk()->assertJsonPath('data.assisted_count', 1)->assertJsonPath('data.duration_ms', 8000)
            ->assertJsonPath('data.avg_response_ms', 2000)->assertJsonPath('data.best_streak', 2)
            ->assertJsonPath('data.results.0.assisted', true)->assertJsonPath('data.results.1.assisted', false);

        $stats = $this->getJson('/api/v1/vocabulary/spelling/stats')->assertOk()->assertJsonCount(6, 'data')->json('data');
        $alphabet = collect($stats)->firstWhere('category', 'ALPHABET');
        $this->assertSame(1, $alphabet['sessions']);
        $this->assertSame(60, $alphabet['best_score_pct']);
        $this->assertNull(collect($stats)->firstWhere('category', 'NAME')['best_score_pct']);

        $this->actingAs($this->admin);
        $this->assertSame(0, collect($this->getJson('/api/v1/vocabulary/spelling/stats')->json('data'))->sum('sessions'));
    }

    public function test_a_retry_checks_a_wrong_item_again_without_storing_scoring_or_charging(): void
    {
        $id = $this->start(['item_count' => 5])->json('data.id');
        $this->answer($id, 1, 'zzz')->assertJsonPath('data.correct', false);
        $item = SpellItem::query()->where('position', 1)->firstOrFail();
        $right = $this->key($id, 1)['canonical'];

        $this->answer($id, 1, $right, ['retry' => true])->assertOk()->assertJsonPath('data.correct', true)->assertJsonPath('data.retry', true)
            ->assertJsonPath('data.recorded', false);
        $this->assertFalse($item->refresh()->is_correct);
        $this->assertSame('zzz', $item->answer_given);
        $this->getJson('/api/v1/vocabulary/spelling/mistakes')->assertJsonPath('count', 1); // a retry never resolves the mistake
        // Without the flag the stored answer still wins; a retry of an item that was not wrong is the normal idempotent path.
        $this->answer($id, 1, $right)->assertJsonPath('data.correct', false)->assertJsonPath('data.duplicate', true);
        $this->answer($id, 2, $this->key($id, 2)['canonical']);
        $this->answer($id, 2, 'zzz', ['retry' => true])->assertJsonPath('data.correct', true)->assertJsonPath('data.duplicate', true);
        $this->postJson(self::URL."/$id/finish")->assertOk()->assertJsonPath('data.correct_count', 1);
    }

    public function test_wrong_answers_become_mistakes_once_and_a_right_answer_resolves_them(): void
    {
        $id = $this->start(['item_count' => 5])->json('data.id');
        $this->answer($id, 1, 'zzz');
        $this->answer($id, 2, $this->key($id, 2)['canonical']);
        $this->getJson('/api/v1/vocabulary/spelling/mistakes')->assertOk()->assertJsonPath('count', 1)->assertJsonPath('data.0.category', 'ALPHABET')
            ->assertJsonPath('data.0.expected', $this->key($id, 1)['canonical'])->assertJsonPath('data.0.miss_count', 1)
            ->assertJsonMissingPath('data.0.answer_key');

        $start = $this->postJson('/api/v1/vocabulary/spelling/mistakes/sessions', ['accent' => 'en-GB', 'item_count' => 5])->assertCreated()
            ->assertJsonPath('data.item_count', 1)->assertJsonPath('data.category', 'WEAK_SPOTS');
        $this->assertStringNotContainsString('answer_key', $start->getContent());
        $again = $start->json('data.id');
        $this->answer($again, 1, $this->key($again, 1)['canonical'])->assertOk()->assertJsonPath('data.correct', true);
        $this->getJson('/api/v1/vocabulary/spelling/mistakes')->assertJsonPath('count', 0);
        $this->postJson('/api/v1/vocabulary/spelling/mistakes/sessions', ['accent' => 'en-GB'])->assertStatus(422);

        $this->actingAs($this->admin);
        $this->getJson('/api/v1/vocabulary/spelling/mistakes')->assertJsonPath('count', 0);
    }

    public function test_finish_scores_all_or_nothing_logs_confusions_and_pays_once(): void
    {
        $id = $this->start(['item_count' => 5])->json('data.id');
        $k1 = $this->key($id, 1)['canonical'];
        $k2 = $this->key($id, 2)['canonical'];
        $this->answer($id, 1, $k1)->assertJsonPath('data.correct', true);
        $this->answer($id, 2, $k2)->assertJsonPath('data.correct', true);
        // One wrong character is still a zero for the item (all-or-nothing).
        $almost = substr($k1, 0, -1).($k1[strlen($k1) - 1] === 'Q' ? 'W' : 'Q');
        $this->answer($id, 3, $almost)->assertJsonPath('data.correct', false);
        // Positions 4 and 5 stay unanswered and count as wrong.

        $res = $this->postJson(self::URL."/$id/finish")->assertOk()->assertJsonPath('data.status', 'SUBMITTED')->assertJsonPath('data.correct_count', 2)
            ->assertJsonPath('data.score_pct', 40)->assertJsonPath('data.answered', 3)->assertJsonPath('data.per_category.0.category', 'ALPHABET')
            ->assertJsonPath('data.per_category.0.total', 5)->assertJsonPath('data.per_category.0.correct', 2)
            ->assertJsonPath('data.xp_awarded', 4)->assertJsonPath('data.xp.xp_total', 14)->assertJsonCount(5, 'data.results');
        $this->assertNotEmpty($res->json('data.confusions'));
        $this->assertLessThanOrEqual(5, count($res->json('data.confusions')));
        $this->assertSame($this->key($id, 4)['canonical'], $res->json('data.results.3.expected'));
        $this->assertFalse($res->json('data.results.3.answered'));

        $this->assertGreaterThan(0, SpellConfusion::query()->where('user_id', $this->learner->id)->count());
        $this->assertGreaterThan(0, SpellConfusionStat::query()->where('user_id', $this->learner->id)->sum('count'));
        $this->assertSame(1, XpLedgerEntry::query()->where('dedupe_key', 'lab:'.$id)->count());
        $this->assertSame(1, (int) DB::table('daily_activity')->where('user_id', $this->learner->id)->value('lab_sessions'));
        $level = DB::table('spell_levels')->where('user_id', $this->learner->id)->first();
        $this->assertSame('ALPHABET', $level->category);
        $this->assertSame(67, (int) $level->recent_pct);
        $this->assertSame(2, (int) $level->level);

        // Double finish: same summary, nothing paid or logged twice.
        $before = [SpellConfusion::query()->count(), (int) SpellConfusionStat::query()->sum('count')];
        $again = $this->postJson(self::URL."/$id/finish")->assertOk();
        $this->assertSame($res->json('data'), $again->json('data'));
        $this->assertSame($before, [SpellConfusion::query()->count(), (int) SpellConfusionStat::query()->sum('count')]);
        $this->assertSame(1, XpLedgerEntry::query()->where('dedupe_key', 'lab:'.$id)->count());
        $this->assertSame(1, (int) DB::table('daily_activity')->where('user_id', $this->learner->id)->value('lab_sessions'));

    }

    public function test_answer_after_finish_is_refused_but_stored_answers_replay(): void
    {
        $id = $this->start()->json('data.id');
        $this->answer($id, 1, $this->key($id, 1)['canonical'])->assertOk();
        $this->postJson(self::URL."/$id/finish")->assertOk();
        $this->answer($id, 1, 'x')->assertOk()->assertJsonPath('data.duplicate', true);
        $this->answer($id, 2, 'x')->assertStatus(409)->assertJsonPath('reason', 'session_finished');
    }

    public function test_full_marks_pay_the_completion_bonus(): void
    {
        $id = $this->start(['item_count' => 5])->json('data.id');
        for ($p = 1; $p <= 5; $p++) {
            $this->answer($id, $p, $this->key($id, $p)['canonical'])->assertJsonPath('data.correct', true);
        }
        $this->postJson(self::URL."/$id/finish")->assertJsonPath('data.score_pct', 100)->assertJsonPath('data.xp_awarded', 15)->assertJsonPath('data.confusions', []);
    }

    public function test_phone_and_address_answers_follow_the_key_rules(): void
    {
        $id = $this->start(['category' => 'PHONE', 'level' => 1])->json('data.id');
        $key = $this->key($id, 1);
        $this->assertSame('digits', $key['input_hint']);
        $digits = preg_replace('/\D/', '', $key['canonical']);
        $this->answer($id, 1, substr($digits, 0, 5).'-'.substr($digits, 5))->assertJsonPath('data.correct', true);
        $this->answer($id, 2, 'O'.substr(preg_replace('/\D/', '', $this->key($id, 2)['canonical']), 1))->assertJsonPath('data.correct', false);
    }

    public function test_expired_session_is_refused_and_marked(): void
    {
        $id = $this->start()->json('data.id');
        $this->travel(61)->minutes();
        $this->answer($id, 1, 'ABC')->assertStatus(409)->assertJsonPath('reason', 'session_expired');
        $this->assertSame('EXPIRED', SpellSession::query()->first()->status->value);
        $this->postJson(self::URL."/$id/finish")->assertStatus(409)->assertJsonPath('reason', 'session_expired');
        $this->getJson(self::URL."/$id")->assertOk()->assertJsonPath('data.status', 'EXPIRED');
        $this->assertSame(0, XpLedgerEntry::query()->count());
    }

    public function test_expire_command_sweeps_active_sessions(): void
    {
        $id = $this->start()->json('data.id');
        $this->travel(2)->hours();
        $this->artisan('spell:expire')->assertSuccessful();
        $this->assertSame('EXPIRED', SpellSession::query()->where('public_id', $id)->first()->status->value);
        $this->assertContains('spell:expire', array_keys(Artisan::all()));
    }

    public function test_other_users_session_is_404(): void
    {
        $id = $this->start()->json('data.id');
        $this->actingAs(User::factory()->create(['password' => self::PASSWORD]));
        $this->getJson(self::URL."/$id")->assertNotFound();
        $this->answer($id, 1, 'ABC')->assertNotFound();
        $this->postJson(self::URL."/$id/finish")->assertNotFound();
        $this->getJson(self::URL)->assertJsonCount(0, 'data');
        $this->assertNull(SpellItem::query()->where('position', 1)->first()->answer_given);
    }

    public function test_free_lab_sessions_are_not_capped_and_paid_plans_remain_unlimited(): void
    {
        for ($i = 0; $i < 7; $i++) {
            $this->start()->assertCreated();
        }
        $this->getJson('/api/v1/vocabulary/gamification')->assertOk()->assertJsonPath('data.lab.plan', 'FREE')
            ->assertJsonPath('data.lab.used_today', 7)->assertJsonPath('data.lab.lab_sessions_per_day', null)->assertJsonPath('data.lab.remaining', null);
        $this->assertSame(7, SpellSession::query()->count());
        $this->getJson('/api/v1/vocabulary/review/queue')->assertOk();

        $paid = User::factory()->create(['password' => self::PASSWORD]);
        Subscription::factory()->create(['user_id' => $paid->id, 'tier' => 'PLUS']);
        $this->actingAs($paid);
        RateLimiter::clear('spell-write');
        for ($i = 0; $i < 4; $i++) {
            $this->start()->assertCreated();
        }
        $this->getJson('/api/v1/vocabulary/gamification')->assertOk()->assertJsonPath('data.lab.plan', 'PLUS')->assertJsonPath('data.lab.remaining', null);
    }

    public function test_simulation_is_rejected_while_the_flag_is_off(): void
    {
        $this->start(['mode' => 'SIMULATION'])->assertStatus(422)->assertJsonPath('reason', 'not_available');
        $this->assertSame(0, SpellSession::query()->count());
    }

    public function test_simulation_when_enabled_hides_results_until_submitted(): void
    {
        config(['vocabulary.lab.simulation_enabled' => true]);
        $res = $this->start(['mode' => 'SIMULATION', 'level' => 3])->assertCreated()->assertJsonPath('data.mode', 'SIMULATION')
            ->assertJsonPath('data.audio.kind', 'synth')->assertJsonPath('data.items.0.max_plays', 1);
        $id = $res->json('data.id');
        $this->start(['mode' => 'SIMULATION', 'level' => 1])->assertJsonPath('data.items.0.max_plays', 2);

        $r = $this->answer($id, 1, $this->key($id, 1)['canonical'])->assertOk()->assertJsonPath('data.recorded', true);
        $this->assertArrayNotHasKey('correct', $r->json('data'));
        $this->assertArrayNotHasKey('expected', $r->json('data'));
        $this->getJson(self::URL."/$id")->assertJsonMissingPath('data.items.0.result');
        $this->postJson(self::URL."/$id/finish")->assertOk()->assertJsonPath('data.correct_count', 1);
        $this->getJson(self::URL."/$id")->assertJsonPath('data.items.0.result.correct', true);
    }

    public function test_weak_spots_expose_confusion_pairs_and_levels(): void
    {
        $this->getJson('/api/v1/vocabulary/spelling/weak-spots')->assertOk()->assertJsonPath('data.pairs', [])->assertJsonPath('data.levels', []);
        $id = $this->start()->json('data.id');
        $this->answer($id, 1, 'ZZZZZ');
        $this->postJson(self::URL."/$id/finish")->assertOk();
        $res = $this->getJson('/api/v1/vocabulary/spelling/weak-spots')->assertOk()->assertJsonPath('data.levels.0.category', 'ALPHABET');
        $this->assertNotEmpty($res->json('data.pairs'));
        $this->assertGreaterThanOrEqual($res->json('data.pairs.1.count') ?? 0, $res->json('data.pairs.0.count'));
        $this->assertArrayHasKey('kind', $res->json('data.pairs.0'));
        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));

        $this->actingAs(User::factory()->create(['password' => self::PASSWORD]));
        $this->getJson('/api/v1/vocabulary/spelling/weak-spots')->assertJsonPath('data.pairs', []);
    }

    public function test_level_moves_up_after_a_strong_window(): void
    {
        config(['vocabulary.lab.level_window' => 5]);
        $id = $this->start(['level' => 2, 'item_count' => 5])->json('data.id');
        for ($p = 1; $p <= 5; $p++) {
            $this->answer($id, $p, $this->key($id, $p)['canonical']);
        }
        $this->postJson(self::URL."/$id/finish")->assertOk();
        $row = DB::table('spell_levels')->where('user_id', $this->learner->id)->first();
        $this->assertSame([3, 100], [(int) $row->level, (int) $row->recent_pct]);
    }

    public function test_no_typed_answer_in_the_logs(): void
    {
        $spy = Log::spy();
        $id = $this->start()->json('data.id');
        $this->answer($id, 1, 'SECRETANSWER');
        $this->postJson(self::URL."/$id/finish");
        $spy->shouldNotHaveReceived('info');
        $spy->shouldNotHaveReceived('debug');
        $this->assertTrue(true);
    }

    public function test_answers_have_their_own_rate_limit(): void
    {
        $id = $this->start()->json('data.id');
        RateLimiter::clear('spell-answer');
        $limited = 0;
        for ($i = 0; $i < 95; $i++) {
            $limited += $this->answer($id, 1, 'A')->status() === 429 ? 1 : 0;
        }
        $this->assertGreaterThan(0, $limited);
        $this->assertLessThan(95, $limited, 'the global 60/min bucket does not apply to answers');
    }
}
