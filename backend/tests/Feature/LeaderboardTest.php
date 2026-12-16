<?php

namespace Tests\Feature;

use App\Enums\XpEventType;
use App\Models\User;
use App\Models\UserGamification;
use App\Services\Gamification\XpService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** XP leaderboard (ADR-021). Wednesday 2026-12-09 12:00 GMT+7, week 2026-12-07 to 2026-12-13. */
class LeaderboardTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/leaderboard';

    private int $seq = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->at('2026-12-09 12:00:00');
    }

    private function at(string $local): void
    {
        $this->travelTo(CarbonImmutable::parse($local, 'Asia/Ho_Chi_Minh'));
    }

    /** @param array<string, mixed> $attributes */
    private function learner(?string $nickname = null, array $attributes = []): User
    {
        return User::factory()->create(['nickname' => $nickname] + $attributes);
    }

    private function earn(User $user, int $xp, XpEventType $type = XpEventType::GAME_ROUND, ?string $day = null): void
    {
        $day = CarbonImmutable::parse($day ?? CarbonImmutable::now('Asia/Ho_Chi_Minh')->toDateString(), 'Asia/Ho_Chi_Minh');
        app(XpService::class)->award($user, $type, 'ref', $xp, 'test:'.++$this->seq, $day);
    }

    private function board(User $as, string $period = 'week'): array
    {
        return $this->actingAs($as)->getJson(self::URL.'?period='.$period)->assertOk()->json('data');
    }

    private function names(array $data): array
    {
        return array_column($data['entries'], 'nickname');
    }

    private function row(User $user): object
    {
        return DB::table('user_gamification')->where('user_id', $user->id)->first();
    }

    private function close(): void
    {
        $this->artisan('leaderboard:close-week')->assertSuccessful();
    }

    public function test_review_xp_is_ranked_in_full(): void
    {
        $user = $this->learner('a');
        $this->earn($user, 150, XpEventType::REVIEW);
        $this->earn($user, 250, XpEventType::REVIEW);

        $this->assertSame([400, 400], [(int) $this->row($user)->xp_total, (int) $this->row($user)->ranked_xp_total]);
        $this->assertSame(400, $this->board($user, 'day')['me']['xp']);
    }

    public function test_my_xp_is_the_xp_of_the_board_period(): void
    {
        $user = $this->learner('a');
        $this->at('2026-12-01 10:00:00'); // an earlier week
        $this->earn($user, 100);
        $this->at('2026-12-08 10:00:00'); // Tuesday of this week
        $this->earn($user, 20);
        $this->at('2026-12-09 10:00:00');
        $this->earn($user, 3);

        $mine = fn (string $period) => $this->board($user, $period)['me']['xp'];
        $this->assertSame([3, 23, 123], [$mine('day'), $mine('week'), $mine('all')]);
    }

    public function test_day_and_week_follow_gmt_plus_7(): void
    {
        $user = $this->learner('a');
        $this->at('2026-12-13 23:59:00'); // Sunday
        $this->earn($user, 10);
        $board = $this->board($user);
        $this->assertSame(10, $board['me']['xp']);
        $this->assertSame('2026-12-14T00:00:00+07:00', $board['ends_at']);
        $this->assertSame('2026-12-14T00:00:00+07:00', $this->board($user, 'day')['ends_at']);
        $this->assertNull($this->board($user, 'all')['ends_at']);

        $this->at('2026-12-14 00:01:00'); // still Sunday in UTC
        foreach (['day', 'week'] as $period) {
            $this->assertSame([], $this->board($user, $period)['entries'], $period);
        }
        $this->assertSame(10, $this->board($user, 'all')['me']['xp']);
    }

    public function test_ties_go_to_whoever_reached_the_total_first_and_xp_to_next_passes_them(): void
    {
        [$a, $b, $c] = [$this->learner('a'), $this->learner('b'), $this->learner('c')];
        $this->earn($b, 50);
        $this->at('2026-12-09 12:05:00');
        $this->earn($c, 50);
        $this->earn($a, 20);
        $this->at('2026-12-09 12:10:00');
        $this->earn($a, 30);

        foreach (['day', 'week', 'all'] as $period) {
            $data = $this->board($a, $period);
            $this->assertSame(['b', 'c', 'a'], $this->names($data), $period);
            $this->assertSame([1, 2, 3], array_column($data['entries'], 'rank'));
            $this->assertSame([3, 50, 1], [$data['me']['rank'], $data['me']['xp'], $data['me']['xp_to_next_rank']]);
        }
        $this->assertNull($this->board($b)['me']['xp_to_next_rank']);
    }

    public function test_only_active_accounts_with_ranked_xp_are_listed(): void
    {
        $me = $this->learner('me');
        $others = [
            'suspended' => $this->learner('suspended'),
            'deleted' => $this->learner('deleted'), 'admin' => User::factory()->admin()->create(['nickname' => 'admin']),
        ];
        foreach ([$me, ...array_values($others)] as $u) {
            $this->earn($u, 10);
        }
        $this->learner('idle');
        $others['suspended']->forceFill(['status' => 'SUSPENDED'])->save();
        $others['deleted']->delete();

        foreach (['day', 'week', 'all'] as $period) {
            $this->assertSame(['me', 'admin'], $this->names($this->board($me, $period)), $period);
        }
        $this->assertSame(2, $this->board($others['admin'])['me']['rank']);

        $this->close();
        $this->at('2026-12-14 09:00:00');
        $this->close();
        $last = $this->actingAs($me)->getJson(self::URL.'/last-week')->assertOk()->json('data.entries');
        $this->assertSame(['me', 'admin'], array_column($last, 'nickname'));
    }

    public function test_responses_never_carry_the_full_name_email_or_user_id(): void
    {
        $me = $this->learner(null, ['name' => 'Secret Realname', 'email' => 'secret@example.com']);
        $this->earn($me, 10);
        $entry = $this->board($me)['entries'][0];
        $key = $this->row($me)->leaderboard_key;
        $this->assertSame(['rank', 'key', 'nickname', 'code', 'avatar_url', 'avatar_id', 'avatar_emoji', 'level', 'aura_tier', 'xp', 'is_me', 'rank_change'], array_keys($entry));
        // No nickname: anonymous; the full name is never sent.
        $this->assertSame([$key, null, substr($key, -4), null, true], [$entry['key'], $entry['nickname'], $entry['code'], $entry['avatar_url'], $entry['is_me']]);

        $this->at('2026-12-14 09:00:00');
        $this->earn($me, 10);
        $this->close();
        foreach (['', '?period=all', '/last-week'] as $path) {
            $res = $this->actingAs($me)->getJson(self::URL.$path)->assertOk();
            $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
            $this->assertNotEmpty($res->json('data.entries'), $path);
            foreach (['Secret Realname', 'secret@example.com', 'user_id', '"email"', '"name"', '"id"'] as $needle) {
                $this->assertStringNotContainsString($needle, $res->getContent(), $path);
            }
        }
    }

    public function test_entries_carry_the_preset_and_emoji_avatar_everywhere(): void
    {
        $preset = $this->learner('preset');
        $preset->forceFill(['avatar_id' => 'owl', 'avatar_emoji' => null])->save();
        $emoji = $this->learner('emoji');
        $emoji->forceFill(['avatar_emoji' => 'X'])->save();
        $this->earn($preset, 20);
        $this->earn($emoji, 10);
        $expected = [['owl', null], [null, 'X']];
        $pairs = fn (string $path) => array_map(fn (array $e) => [$e['avatar_id'], $e['avatar_emoji']],
            $this->actingAs($preset)->getJson(self::URL.$path)->assertOk()->json('data.entries'));

        $this->assertSame($expected, $pairs(''));
        $this->at('2026-12-14 00:05:00');
        $this->close();
        $this->assertSame($expected, $pairs('/last-week'));
    }

    public function test_entries_carry_the_aura_of_learners_who_show_it(): void
    {
        $shown = $this->learner('shown');
        $off = $this->learner('off');
        $this->earn($shown, 20);
        $this->earn($off, 10);
        DB::table('user_gamification')->update(['level' => 10]);
        DB::table('user_gamification')->where('user_id', $off->id)->update(['show_aura' => false]);

        $this->assertSame([2, 0], array_column($this->board($shown)['entries'], 'aura_tier'));
    }

    public function test_backdated_xp_does_not_add_to_a_finished_week(): void
    {
        $user = $this->learner('a');
        $this->earn($user, 40, XpEventType::REVIEW, '2026-12-06'); // Sunday of last week, synced today

        $row = $this->row($user);
        $this->assertSame([40, 0, null], [(int) $row->xp_total, (int) $row->ranked_xp_total, $row->ranked_at]);
        $day = DB::table('daily_activity')->where('user_id', $user->id)->where('day_key', '2026-12-06')->first();
        $this->assertSame([40, 0, null], [(int) $day->xp, (int) $day->ranked_xp, $day->ranked_at]);
        $this->assertSame([], $this->board($user, 'all')['entries']);

        $this->earn($user, 5, XpEventType::REVIEW, '2026-12-07'); // an earlier day of this week counts
        $this->assertSame(5, (int) $this->row($user)->ranked_xp_total);
    }

    public function test_access_and_validation(): void
    {
        $this->getJson(self::URL)->assertStatus(401);
        $this->actingAs(User::factory()->notOnboarded()->create())->getJson(self::URL)->assertStatus(403);
        $this->actingAs($this->learner())->getJson(self::URL.'?period=month')->assertStatus(422);
        $data = $this->actingAs($this->learner())->getJson(self::URL)->assertOk()->json('data');
        $this->assertSame(['week', []], [$data['period'], $data['entries']]);
    }

    public function test_top_limit_keeps_the_callers_own_rank(): void
    {
        config(['vocabulary.leaderboard.top' => 2]);
        $users = array_map(fn ($n) => $this->learner("u{$n}"), [0, 1, 2]);
        foreach ($users as $i => $u) {
            $this->earn($u, 30 - $i * 10);
        }
        $data = $this->board($users[2]);
        $this->assertSame(['u0', 'u1'], $this->names($data));
        $this->assertSame([3, 11], [$data['me']['rank'], $data['me']['xp_to_next_rank']]);
    }

    public function test_rank_change_compares_with_the_previous_period(): void
    {
        [$a, $b, $new] = [$this->learner('a'), $this->learner('b'), $this->learner('new')];
        $this->at('2026-12-01 12:00:00'); // last week
        $this->earn($a, 20);
        $this->earn($b, 10);
        $this->at('2026-12-08 12:00:00'); // yesterday
        $this->earn($a, 20);
        $this->earn($b, 10);
        $this->at('2026-12-09 12:00:00');
        $this->earn($b, 100);
        $this->earn($a, 5);
        $this->earn($new, 1);

        foreach (['day', 'week', 'all'] as $period) {
            $data = $this->board($b, $period);
            $this->assertSame(['b', 'a', 'new'], $this->names($data), $period);
            $this->assertSame([1, -1, null], array_column($data['entries'], 'rank_change'), $period);
            $this->assertSame(1, $data['me']['rank_change']);
        }
    }

    public function test_avatar_is_served_only_for_a_visible_learner(): void
    {
        Storage::fake('local');
        $owner = $this->learner('a');
        $path = "avatars/{$owner->id}/avatar-".str_repeat('a', 32).'.png';
        Storage::disk('local')->put($path, 'png');
        $owner->forceFill(['avatar_image_path' => $path])->save();
        $viewer = $this->learner('b');
        UserGamification::ensureFor($owner->id);
        $url = self::URL.'/avatar/'.$this->row($owner)->leaderboard_key;

        $this->actingAs($viewer)->getJson($url)->assertNotFound(); // no ranked XP yet
        $this->earn($owner, 10);
        $this->assertStringEndsWith($url, $this->board($viewer)['entries'][0]['avatar_url']);
        $res = $this->actingAs($viewer)->get($url)->assertOk();
        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
        $this->assertSame('nosniff', $res->headers->get('X-Content-Type-Options'));
        $this->assertSame('png', $res->streamedContent());

        $this->getJson(self::URL.'/avatar/'.UserGamification::newLeaderboardKey())->assertNotFound();
        $owner->forceFill(['status' => 'SUSPENDED'])->save();
        $this->getJson($url)->assertNotFound();
        $owner->forceFill(['status' => 'ACTIVE'])->save();
        Storage::disk('local')->delete($path);
        $this->getJson($url)->assertNotFound();
        $owner->delete();
        $this->getJson($url)->assertNotFound();
    }

    public function test_keys_are_created_lazily_and_are_random(): void
    {
        $user = $this->learner('a');
        UserGamification::ensureFor($user->id);

        DB::table('user_gamification')->where('user_id', $user->id)->update(['leaderboard_key' => null]);
        $this->earn($user, 1);
        $this->assertSame(26, strlen($this->row($user)->leaderboard_key));
        $codes = array_map(fn () => substr(UserGamification::newLeaderboardKey(), -4), range(1, 20));
        $this->assertGreaterThan(18, count(array_unique($codes)));
    }

    public function test_close_week_stores_the_podium_and_awards_the_champion_once(): void
    {
        $users = array_map(fn ($n) => $this->learner("u{$n}"), range(0, 3));
        foreach ($users as $i => $u) {
            $this->earn($u, 40 - $i * 10);
        }
        $this->actingAs($users[0])->getJson(self::URL.'/last-week')->assertOk()->assertExactJson(['data' => ['week_start' => null, 'week_end' => null, 'entries' => []]]);
        $this->close(); // the week is not over
        $this->assertSame(0, DB::table('leaderboard_week_results')->count());

        $this->at('2026-12-14 00:05:00');
        $this->close();
        $this->close(); // a second run changes nothing
        $this->assertSame(3, DB::table('leaderboard_week_results')->count());
        $this->assertSame([$users[0]->id], DB::table('user_badges')->where('badge_key', 'weekly_champion')->pluck('user_id')->all());

        $data = $this->actingAs($users[1])->getJson(self::URL.'/last-week')->assertOk()->json('data');
        $this->assertSame(['2026-12-07', '2026-12-13'], [$data['week_start'], $data['week_end']]);
        $this->assertSame([[1, 'u0', 40], [2, 'u1', 30], [3, 'u2', 20]], array_map(fn ($e) => [$e['rank'], $e['nickname'], $e['xp']], $data['entries']));
        $this->assertTrue($data['entries'][1]['is_me']);
    }

    public function test_first_close_starts_with_the_week_that_just_ended(): void
    {
        $user = $this->learner('a');
        $this->earn($user, 10);
        $this->at('2026-12-30 12:00:00');
        $this->close();
        $this->assertSame(['2026-12-21'],
            DB::table('leaderboard_weeks')->orderBy('week_start')->pluck('week_start')->all());
    }

    public function test_missed_weeks_are_caught_up(): void
    {
        $this->earn($this->learner('a'), 10);
        $this->at('2026-12-14 00:05:00');
        $this->close();
        $this->at('2026-12-30 12:00:00');
        $this->close();
        $this->assertSame(['2026-12-07', '2026-12-14', '2026-12-21'],
            DB::table('leaderboard_weeks')->orderBy('week_start')->pluck('week_start')->all());
    }

    public function test_backfill_recalculates_from_the_ledger_and_can_run_again(): void
    {
        $user = $this->learner('a');
        DB::table('user_gamification')->insert(['user_id' => $user->id, 'xp_total' => 310, 'level' => 3]);
        DB::table('daily_activity')->insert(['user_id' => $user->id, 'day_key' => '2026-12-08', 'xp' => 310]);
        foreach (['REVIEW' => 300, 'GAME_ROUND' => 10] as $type => $delta) {
            DB::table('xp_ledger')->insert(['user_id' => $user->id, 'event_type' => $type, 'source_ref' => 'r', 'delta' => $delta,
                'dedupe_key' => $type, 'day_key' => '2026-12-08']);
        }
        $migration = require database_path('migrations/2026_12_23_100200_backfill_leaderboard_ranked_xp.php');
        $migration->up();
        $key = $this->row($user)->leaderboard_key;
        $migration->up();

        $this->assertSame([310, $key, 310], [(int) $this->row($user)->ranked_xp_total, $this->row($user)->leaderboard_key, (int) $this->row($user)->xp_total]);
        $this->assertSame(310, (int) DB::table('daily_activity')->value('ranked_xp'));
        $this->assertSame(26, strlen($key));
    }
}
