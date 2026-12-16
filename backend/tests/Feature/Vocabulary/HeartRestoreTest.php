<?php

namespace Tests\Feature\Vocabulary;

use App\Models\GameRound;
use App\Models\GameSession;
use App\Models\Subscription;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabReview;
use App\Services\Entitlements\PlanService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Heart regeneration (HRT-07) and restore sessions as games (HRT-01..09). */
class HeartRestoreTest extends VocabularyTestCase
{
    private const GAMES = '/api/v1/vocabulary/games';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
        $this->actingAs($this->learner);
    }

    /** Words the learner got wrong: the latest review is AGAIN. */
    private function mistakes(int $n = 8, ?User $user = null): void
    {
        $user ??= $this->learner;
        for ($i = 1; $i <= $n; $i++) {
            $term = 'lexeme'.chr(96 + $i);
            $w = UserWord::factory()->create(['user_id' => $user->id, 'term' => $term, 'term_key' => $term, 'pos' => 'noun', 'meaning' => "Meaning number $i."]);
            VocabReview::factory()->create(['user_word_id' => $w->id, 'user_id' => $user->id, 'rating' => 'AGAIN']);
        }
    }

    private function usage(int $used, ?string $anchor = null, int $restored = 0, int $regen = 0): void
    {
        DB::table('daily_heart_usages')->updateOrInsert(['user_id' => $this->learner->id, 'usage_date' => '2026-12-08'],
            ['used_count' => $used, 'restored_count' => $restored, 'regen_count' => $regen, 'regen_anchor_at' => $anchor]);
    }

    private function usageRow(): object
    {
        return DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->first();
    }

    private function start(array $over = [])
    {
        return $this->postJson(self::GAMES, $over + ['restore' => true, 'game' => 'MULTIPLE_CHOICE']);
    }

    /** Answers the first $right rounds correctly and every other one wrong. */
    private function play(string $id, int $total, int $right): void
    {
        for ($p = 1; $p <= $total; $p++) {
            $key = GameRound::query()->whereHas('session', fn ($q) => $q->where('public_id', $id))->where('position', $p)->firstOrFail()->payload['key'];
            $this->postJson(self::GAMES."/$id/answer", ['position' => $p, 'response' => $p <= $right ? $key['answer'] : ($key['answer'] + 1) % 4])->assertOk();
        }
    }

    public function test_regeneration_is_computed_without_writes(): void
    {
        $this->usage(5, '2026-12-08 05:00:00'); // anchor = 12:00 local (UTC+7)
        $hearts = fn () => $this->getJson('/api/v1/me/plan')->assertOk()->json('data.hearts');

        $h = $hearts();
        $this->assertSame([0, 5, 60], [$h['remaining'], $h['used_today'], $h['regen_minutes']]);
        $this->assertSame('2026-12-08T13:00:00+07:00', $h['next_heart_at']);

        $this->travelTo(CarbonImmutable::parse('2026-12-08 13:00', 'Asia/Ho_Chi_Minh'));
        $h = $hearts();
        $this->assertSame(1, $h['remaining']);
        $this->assertSame('2026-12-08T14:00:00+07:00', $h['next_heart_at']);

        $this->travelTo(CarbonImmutable::parse('2026-12-08 20:30', 'Asia/Ho_Chi_Minh'));
        $h = $hearts();
        $this->assertSame([5, null], [$h['remaining'], $h['next_heart_at']]);
        $this->assertSame(0, (int) $this->usageRow()->regen_count, 'reads never write');

        $this->travelTo(CarbonImmutable::parse('2026-12-09 00:01', 'Asia/Ho_Chi_Minh'));
        $h = $hearts();
        $this->assertSame([5, 0, null], [$h['remaining'], $h['used_today'], $h['next_heart_at']]);
    }

    public function test_full_balance_has_no_next_heart_and_a_charge_starts_the_timer(): void
    {
        $this->assertNull($this->getJson('/api/v1/me/plan')->json('data.hearts.next_heart_at'));
        $this->usage(0);
        $hearts = app(PlanService::class)->chargeHeart($this->learner);
        $this->assertSame(4, $hearts['remaining']);
        $this->assertSame('2026-12-08 05:00:00', $this->usageRow()->regen_anchor_at);
        $this->assertSame('2026-12-08T13:00:00+07:00', $hearts['next_heart_at']);

        // A later charge keeps the anchor; after 2 hours 2 hearts are written back first.
        $this->travelTo(CarbonImmutable::parse('2026-12-08 14:00', 'Asia/Ho_Chi_Minh'));
        $hearts = app(PlanService::class)->chargeHeart($this->learner);
        $row = $this->usageRow();
        // 1 used at 12:00, 2 hours regained (regen_count 1: only 1 was missing), then the charge at 14:00 starts a new timer.
        $this->assertSame([1, 2, 4], [(int) $row->regen_count, (int) $row->used_count, $hearts['remaining']]);
        $this->assertSame('2026-12-08 07:00:00', $row->regen_anchor_at);
    }

    public function test_restore_session_happy_path_awards_one_heart_once_without_xp(): void
    {
        $this->mistakes(8);
        $this->usage(5, '2026-12-08 05:00:00');

        $res = $this->start()->assertCreated()->assertJsonPath('data.purpose', 'HEART_RESTORE')->assertJsonPath('data.restore', true)
            ->assertJsonPath('data.round_count', 8)->assertJsonPath('data.need_correct', 7);
        $id = $res->json('data.id');
        $this->assertStringNotContainsString('"answer"', $res->getContent());
        $this->play($id, 8, 7); // works at zero hearts

        $done = $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.restore.passed', true)
            ->assertJsonPath('data.restore.hearts_awarded', 1)->assertJsonPath('data.restore.hearts.remaining', 1)
            ->assertJsonMissingPath('data.xp')->assertJsonMissingPath('data.xp_awarded');
        $this->assertSame(1, $done->json('data.restore.hearts.restore.restored_today'));
        $row = $this->usageRow();
        $this->assertSame([5, 1, 0], [(int) $row->used_count, (int) $row->restored_count, (int) $row->regen_count]);

        $again = $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.restore.hearts_awarded', 1);
        $this->assertSame(1, (int) $this->usageRow()->restored_count);
        $this->assertSame($done->json('data.restore.need_correct'), $again->json('data.restore.need_correct'));

        foreach (['xp_ledger', 'daily_activity', 'user_quests', 'user_badges'] as $table) {
            $this->assertSame(0, DB::table($table)->where('user_id', $this->learner->id)->count(), $table);
        }
        $this->getJson(self::GAMES.'/'.$id)->assertOk()->assertJsonPath('data.purpose', 'HEART_RESTORE')->assertJsonPath('data.need_correct', 7);
    }

    public function test_finishing_after_midnight_with_nothing_to_restore_awards_nothing_and_does_not_fail(): void
    {
        $this->mistakes(8);
        $this->travelTo(CarbonImmutable::parse('2026-12-08 23:50', 'Asia/Ho_Chi_Minh'));
        $this->usage(2, '2026-12-08 22:00:00');
        $id = $this->start()->assertCreated()->json('data.id');
        $this->play($id, 8, 8);

        $this->travelTo(CarbonImmutable::parse('2026-12-09 00:10', 'Asia/Ho_Chi_Minh')); // new local day: a fresh, full balance
        $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.restore.passed', true)
            ->assertJsonPath('data.restore.hearts_awarded', 0);
    }

    public function test_a_failed_session_awards_nothing_and_unanswered_counts_as_wrong(): void
    {
        $this->mistakes(8);
        $this->usage(2, '2026-12-08 05:00:00');
        $id = $this->start()->assertCreated()->json('data.id');
        $this->play($id, 6, 6); // 2 unanswered: 6 < 7
        $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.restore.passed', false)->assertJsonPath('data.restore.hearts_awarded', 0);
        $this->assertSame(0, (int) $this->usageRow()->restored_count);
    }

    public function test_start_returns_the_open_session_and_the_cap_and_full_balance_are_enforced(): void
    {
        $this->mistakes(8);
        $this->usage(3, '2026-12-08 05:00:00');
        $id = $this->start()->assertCreated()->json('data.id');
        $this->start()->assertOk()->assertJsonPath('data.id', $id);
        $this->assertSame(1, GameSession::query()->count());

        $this->play($id, 8, 8);
        $this->postJson(self::GAMES."/$id/finish")->assertOk();
        $this->usage(5, '2026-12-08 05:00:00', restored: 3);
        $this->start()->assertStatus(422)->assertJsonPath('reason', 'restore_cap_reached');
        $this->assertFalse($this->getJson('/api/v1/me/plan')->json('data.hearts.restore.eligible'));

        $this->usage(0);
        $this->start()->assertStatus(422)->assertJsonPath('reason', 'not_needed');
    }

    public function test_the_balance_never_exceeds_the_limit_and_the_cap_stops_the_fourth(): void
    {
        $this->mistakes(8);
        config(['vocabulary.hearts.restore.session_minutes' => 180]);
        $this->usage(1, '2026-12-08 05:00:00'); // one heart missing
        $id = $this->start()->assertCreated()->json('data.id');
        $this->play($id, 8, 8);
        // The missing heart is regained by time before the finish: nothing to award.
        $this->travelTo(CarbonImmutable::parse('2026-12-08 14:00', 'Asia/Ho_Chi_Minh'));
        $this->postJson(self::GAMES."/$id/finish")->assertOk()->assertJsonPath('data.restore.hearts_awarded', 0)->assertJsonPath('data.restore.hearts.remaining', 5);
        $row = $this->usageRow();
        $this->assertSame([1, 0, 1], [(int) $row->used_count, (int) $row->restored_count, (int) $row->regen_count]);
    }

    public function test_cap_of_three_per_day(): void
    {
        $this->mistakes(8);
        $this->usage(5, '2026-12-08 05:00:00');
        for ($i = 1; $i <= 3; $i++) {
            $id = $this->start()->assertCreated()->json('data.id');
            $this->play($id, 8, 8);
            $this->postJson(self::GAMES."/$id/finish")->assertJsonPath('data.restore.hearts_awarded', 1);
        }
        $this->assertSame(3, $this->getJson('/api/v1/me/plan')->json('data.hearts.restore.restored_today'));
        $this->assertSame(3, $this->getJson('/api/v1/me/plan')->json('data.hearts.remaining'));
        $this->start()->assertStatus(422)->assertJsonPath('reason', 'restore_cap_reached');
    }

    public function test_errors_not_applicable_no_mistakes_and_ownership(): void
    {
        $this->usage(5, '2026-12-08 05:00:00');
        $this->mistakes(3);
        $this->start()->assertStatus(422)->assertJsonPath('reason', 'no_mistakes');
        $this->assertFalse($this->getJson('/api/v1/me/plan')->json('data.hearts.restore.eligible'));

        $this->mistakes(8, $other = User::factory()->create(['onboarding_completed_at' => now()]));
        $this->actingAs($other);
        DB::table('daily_heart_usages')->insert(['user_id' => $other->id, 'usage_date' => '2026-12-08', 'used_count' => 2]);
        $id = $this->start()->assertCreated()->json('data.id');

        $this->actingAs($this->learner);
        $this->postJson(self::GAMES."/$id/answer", ['position' => 1, 'response' => 0])->assertNotFound();
        $this->postJson(self::GAMES."/$id/finish")->assertNotFound();

        Subscription::factory()->create(['user_id' => $this->learner->id, 'tier' => 'PLUS']);
        $this->start()->assertForbidden()->assertJsonPath('reason', 'not_applicable');
    }

    public function test_expired_session_awards_nothing(): void
    {
        $this->mistakes(8);
        $this->usage(5, '2026-12-08 05:00:00');
        $id = $this->start()->assertCreated()->json('data.id');
        $this->play($id, 8, 8);
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:31', 'Asia/Ho_Chi_Minh'));
        $this->postJson(self::GAMES."/$id/finish")->assertStatus(409)->assertJsonPath('reason', 'session_expired');
        $this->assertSame(0, (int) $this->usageRow()->restored_count);
        // A new one can be started once the old one expired.
        $this->start()->assertCreated();
    }

    public function test_ordinary_games_still_need_hearts_and_mistakes_source_works(): void
    {
        $this->mistakes(8);
        $this->usage(5, '2026-12-08 05:00:00');
        $this->postJson(self::GAMES, ['game' => 'MULTIPLE_CHOICE', 'source_kind' => 'MISTAKES'])->assertForbidden()->assertJsonPath('reason', 'hearts_exhausted');
    }
}
