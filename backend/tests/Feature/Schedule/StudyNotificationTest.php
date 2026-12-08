<?php

namespace Tests\Feature\Schedule;

use App\Models\NotificationRead;
use App\Models\StudySession;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Notifications of personal study sessions and `next_trigger_at` (ADR-019, DRAFT). */
class StudyNotificationTest extends ScheduleTestCase
{
    private const FEED = '/api/v1/me/notifications';

    private function study(User $user, string $startsAt, string $endsAt, array $attrs = []): StudySession
    {
        return StudySession::factory()->create($attrs + ['user_id' => $user->id, 'starts_at' => $startsAt, 'ends_at' => $endsAt, 'created_at' => $this->longAgo(), 'updated_at' => $this->longAgo()]);
    }

    private function feed(User $user): array
    {
        return $this->actingAs($user)->getJson(self::FEED)->assertOk()->json('data');
    }

    public function test_study_sessions_fire_all_four_triggers_for_their_owner_only(): void
    {
        $user = $this->oldUser();
        $other = $this->oldUser();
        $s = $this->study($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00', ['title' => 'Writing review', 'notes' => 'Task 2']);

        $feed = $this->feed($user);
        $this->assertSame(['END', 'START', 'BEFORE_15', 'BEFORE_30'], array_column($feed['items'], 'trigger'));
        $this->assertSame(4, $feed['unread_count']);
        $this->assertSame([
            'key' => $this->key('study:'.$s->public_id, '2026-12-10 11:30:00', 'END'), 'kind' => 'study', 'trigger' => 'END', 'item_title' => 'Writing review',
            'fired_at' => '2026-12-10T11:30:00+00:00', 'starts_at' => '2026-12-10T11:00:00+00:00', 'ends_at' => '2026-12-10T11:30:00+00:00',
            'all_day' => false, 'link' => null, 'read' => false,
        ], $feed['items'][0]);
        $this->assertLessThanOrEqual(80, strlen($feed['items'][0]['key']));

        $this->assertSame([], $this->feed($other)['items']);
        $this->assertNull($this->feed($other)['next_trigger_at']);
    }

    public function test_extending_a_session_raises_a_fresh_end_notice(): void
    {
        $user = $this->oldUser();
        $s = $this->study($user, '2026-12-10 10:00:00', '2026-12-10 10:30:00');
        $this->actingAs($user)->postJson(self::FEED.'/read', ['keys' => [$this->key('study:'.$s->public_id, '2026-12-10 10:30:00', 'END')]])->assertNoContent();

        $s->update(['ends_at' => '2026-12-10 11:30:00']);

        $end = $this->feed($user)['items'][0];
        $this->assertSame($this->key('study:'.$s->public_id, '2026-12-10 11:30:00', 'END'), $end['key']);
        $this->assertFalse($end['read']);
    }

    public function test_study_sessions_stay_out_of_the_schedule(): void
    {
        $user = $this->oldUser();
        $this->study($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00');

        $this->actingAs($user)->getJson('/api/v1/me/schedule?from='.urlencode('2026-12-01T00:00:00Z').'&to='.urlencode('2026-12-31T00:00:00Z'))
            ->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_study_keys_can_be_marked_read_but_not_by_another_user(): void
    {
        $user = $this->oldUser();
        $s = $this->study($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $key = $this->key('study:'.$s->public_id, '2026-12-10 11:00:00', 'START');

        $this->actingAs($this->oldUser())->postJson(self::FEED.'/read', ['keys' => [$key]])->assertNoContent();
        $this->assertSame(0, NotificationRead::count());

        $this->actingAs($user)->postJson(self::FEED.'/read', ['keys' => [$key]])->assertNoContent();
        $this->assertSame(3, $this->feed($user)['unread_count']);
    }

    public function test_next_trigger_at_is_the_earliest_future_trigger_across_sources(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-10 20:00:00');                                                       // 19:30
        $this->publishedExam('2026-12-10 18:00:00');                                               // 17:30
        $this->courseWithSession($user, '2026-12-10 16:00:00', '2026-12-10 17:00:00');             // 15:30
        $this->study($user, '2026-12-10 14:00:00', '2026-12-10 15:00:00');                         // 13:30
        $this->study($this->oldUser(), '2026-12-10 12:31:00', '2026-12-10 13:00:00');              // not mine
        $this->event('2026-12-10 12:32:00', null, ['status' => 'CANCELLED']);

        $feed = $this->feed($user);
        $this->assertSame('2026-12-10T13:30:00+00:00', $feed['next_trigger_at']);
        $this->assertSame([], $feed['items'], 'future triggers are not listed');
        $this->assertSame(0, $feed['unread_count']);

        // Strictly after now: the trigger that just fired is listed and the next one is announced.
        Carbon::setTestNow(Carbon::parse('2026-12-10 13:30:00', 'UTC'));
        $feed = $this->feed($user);
        $this->assertSame('2026-12-10T13:45:00+00:00', $feed['next_trigger_at']);
        $this->assertSame(['BEFORE_30'], array_column($feed['items'], 'trigger'));
        $this->assertSame(1, $feed['unread_count']);
    }

    public function test_next_trigger_at_can_be_an_end_of_a_running_item(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-01 09:00:00', '2026-12-11 12:00:00'); // started before the window, ends exactly 24 h ahead

        $this->assertSame('2026-12-11T12:00:00+00:00', $this->feed($user)['next_trigger_at']);
    }

    public function test_next_trigger_at_is_null_beyond_24_hours(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-11 12:30:01', '2026-12-11 13:00:00'); // BEFORE_30 at 24 h + 1 s
        $this->study($user, '2026-12-12 09:00:00', '2026-12-12 10:00:00');
        $this->assertNull($this->feed($user)['next_trigger_at']);

        $this->event('2026-12-11 12:30:00'); // BEFORE_30 exactly 24 h ahead
        $this->assertSame('2026-12-11T12:00:00+00:00', $this->feed($user)['next_trigger_at']);
    }

    public function test_all_day_items_only_announce_their_start(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-10 17:00:00', '2026-12-11 16:59:59', ['all_day' => true]);

        $this->assertSame('2026-12-10T17:00:00+00:00', $this->feed($user)['next_trigger_at']);

        Carbon::setTestNow(Carbon::parse('2026-12-11 00:00:00', 'UTC'));
        $this->assertNull($this->feed($user)['next_trigger_at'], 'no END for an all-day item');
    }

    public function test_query_count_stays_constant_with_study_sessions_and_future_items(): void
    {
        $user = $this->oldUser();
        $measure = function () use ($user): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAs($user)->getJson(self::FEED)->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };
        $this->study($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $few = $measure();
        for ($i = 0; $i < 6; $i++) {
            $this->study($user, '2026-12-10 10:00:00', '2026-12-10 10:30:00');
            $this->study($user, '2026-12-10 15:00:00', '2026-12-10 15:30:00');
        }
        $this->assertSame($few, $measure());
    }
}
