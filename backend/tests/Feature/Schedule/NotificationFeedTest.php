<?php

namespace Tests\Feature\Schedule;

use App\Models\CourseEnrollment;
use App\Models\NotificationRead;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class NotificationFeedTest extends ScheduleTestCase
{
    private const FEED = '/api/v1/me/notifications';

    private const READ = '/api/v1/me/notifications/read';

    private function feed(User $user): array
    {
        return $this->actingAs($user)->getJson(self::FEED)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->json('data');
    }

    /** @return array<string, string> trigger => fired_at for one item key prefix */
    private function fired(array $feed, string $itemId): array
    {
        $out = [];
        foreach ($feed['items'] as $i) {
            if (str_starts_with($i['key'], $itemId.':')) {
                $out[$i['trigger']] = $i['fired_at'];
            }
        }

        return $out;
    }

    public function test_requires_auth_and_onboarding(): void
    {
        $this->getJson(self::FEED)->assertStatus(401);
        $this->postJson(self::READ, ['all' => true])->assertStatus(401);
        $this->actingAs(User::factory()->notOnboarded()->create());
        $this->getJson(self::FEED)->assertStatus(403);
    }

    public function test_empty_feed_shape(): void
    {
        $this->assertSame(['unread_count' => 0, 'server_now' => '2026-12-10T12:00:00+00:00', 'next_trigger_at' => null, 'items' => []], $this->feed($this->oldUser()));
    }

    public function test_four_triggers_fire_exactly_at_their_boundaries(): void
    {
        $user = $this->oldUser();
        $event = $this->event('2026-12-10 13:00:00', '2026-12-10 14:00:00', ['title' => 'Workshop']);
        $id = 'event:'.$event->public_id;

        $expect = [
            ['2026-12-10 12:29:59', []],
            ['2026-12-10 12:30:00', ['BEFORE_30' => '2026-12-10T12:30:00+00:00']],
            ['2026-12-10 12:44:59', ['BEFORE_30' => '2026-12-10T12:30:00+00:00']],
            ['2026-12-10 12:45:00', ['BEFORE_30' => '2026-12-10T12:30:00+00:00', 'BEFORE_15' => '2026-12-10T12:45:00+00:00']],
            ['2026-12-10 12:59:59', ['BEFORE_30' => '2026-12-10T12:30:00+00:00', 'BEFORE_15' => '2026-12-10T12:45:00+00:00']],
            ['2026-12-10 13:00:00', ['BEFORE_30' => '2026-12-10T12:30:00+00:00', 'BEFORE_15' => '2026-12-10T12:45:00+00:00', 'START' => '2026-12-10T13:00:00+00:00']],
            ['2026-12-10 13:59:59', ['BEFORE_30' => '2026-12-10T12:30:00+00:00', 'BEFORE_15' => '2026-12-10T12:45:00+00:00', 'START' => '2026-12-10T13:00:00+00:00']],
            ['2026-12-10 14:00:00', ['BEFORE_30' => '2026-12-10T12:30:00+00:00', 'BEFORE_15' => '2026-12-10T12:45:00+00:00', 'START' => '2026-12-10T13:00:00+00:00', 'END' => '2026-12-10T14:00:00+00:00']],
        ];
        foreach ($expect as [$at, $triggers]) {
            Carbon::setTestNow(Carbon::parse($at, 'UTC'));
            $this->assertEqualsCanonicalizing($triggers, $this->fired($this->feed($user), $id), "at $at");
        }
    }

    public function test_item_without_end_has_no_end_trigger_and_keys_and_fields_are_exact(): void
    {
        $user = $this->oldUser();
        $exam = $this->publishedExam('2026-12-10 11:00:00', null, ['slug' => 'speed-test', 'title' => 'Speed test']);

        $feed = $this->feed($user);
        $this->assertSame(['START', 'BEFORE_15', 'BEFORE_30'], array_column($feed['items'], 'trigger'), 'no END trigger without ends_at');
        $this->assertSame([
            'key' => $this->key('exam:'.$exam->public_id, '2026-12-10 11:00:00', 'START'), 'kind' => 'exam', 'trigger' => 'START', 'item_title' => 'Speed test',
            'fired_at' => '2026-12-10T11:00:00+00:00', 'starts_at' => '2026-12-10T11:00:00+00:00', 'ends_at' => null,
            'all_day' => false, 'link' => '/dashboard/exams/speed-test', 'read' => false,
        ], $feed['items'][0]);
        $this->assertLessThanOrEqual(80, strlen($feed['items'][0]['key']));
    }

    public function test_seven_day_window_boundary(): void
    {
        $user = $this->oldUser();
        $in = $this->event('2026-12-03 12:00:00');   // START exactly 7 days ago: still listed
        $out = $this->event('2026-12-03 11:59:59');  // 1 s older: gone

        $keys = array_column($this->feed($user)['items'], 'key');
        $this->assertContains($this->key('event:'.$in->public_id, '2026-12-03 12:00:00', 'START'), $keys);
        $this->assertNotContains($this->key('event:'.$out->public_id, '2026-12-03 11:59:59', 'START'), $keys);
    }

    public function test_nothing_before_the_users_registration(): void
    {
        $user = User::factory()->create(['created_at' => '2026-12-10 11:00:00']);
        $this->event('2026-12-10 10:00:00', '2026-12-10 10:30:00', ['title' => 'before registration']);   // all triggers earlier
        $partial = $this->event('2026-12-10 11:20:00', '2026-12-10 11:40:00', ['title' => 'straddles']);   // BEFORE_30 at 10:50 is earlier

        $fired = $this->fired($this->feed($user), 'event:'.$partial->public_id);
        $this->assertEqualsCanonicalizing(['BEFORE_15', 'START', 'END'], array_keys($fired));
        $this->assertCount(3, $this->feed($user)['items']);
    }

    public function test_newest_first_limit_30_and_unread_counts_everything(): void
    {
        $user = $this->oldUser();
        // 10 events, all four triggers fired in the last days => 40 fired triggers, 30 listed.
        for ($i = 0; $i < 10; $i++) {
            $start = $this->now->copy()->subDays(2)->addMinutes($i * 10);
            $this->event($start->toDateTimeString(), $start->copy()->addHour()->toDateTimeString());
        }
        $feed = $this->feed($user);
        $this->assertCount(30, $feed['items']);
        $this->assertSame(40, $feed['unread_count']);
        $times = array_column($feed['items'], 'fired_at');
        $sorted = $times;
        rsort($sorted);
        $this->assertSame($sorted, $times, 'newest first');
    }

    public function test_cancelled_events_unpublished_exams_and_foreign_courses_produce_nothing(): void
    {
        $user = $this->oldUser();
        $other = $this->oldUser();
        $this->event('2026-12-10 11:00:00', null, ['status' => 'CANCELLED']);
        $draft = $this->publishedExam('2026-12-10 11:00:00');
        $draft->update(['status' => 'ARCHIVED']);
        $this->courseWithSession($other, '2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $unpublished = $this->courseWithSession($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $unpublished->course->update(['status' => 'DRAFT']);

        $this->assertSame(0, $this->feed($user)['unread_count']);
        $this->assertSame(4, $this->feed($other)['unread_count'], 'the enrolled user does get the session triggers');
    }

    public function test_enrolled_users_get_course_session_notifications(): void
    {
        $user = $this->oldUser();
        $session = $this->courseWithSession($user, '2026-12-10 12:10:00', '2026-12-10 13:00:00', ['title' => 'Speaking']);
        $feed = $this->feed($user);
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], array_column($feed['items'], 'trigger'));
        $this->assertSame('Speaking · Lesson 1', $feed['items'][0]['item_title']);
        $this->assertSame('course', $feed['items'][0]['kind']);
        $this->assertSame($this->key('session:'.$session->id, '2026-12-10 12:10:00', 'BEFORE_15'), $feed['items'][0]['key']);
    }

    public function test_mark_read_by_keys_then_all(): void
    {
        $user = $this->oldUser();
        $event = $this->event('2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $id = 'event:'.$event->public_id;

        $this->assertSame(4, $this->feed($user)['unread_count']);
        $this->postJson(self::READ, ['keys' => [$this->key($id, '2026-12-10 11:00:00', 'START')]])->assertNoContent();
        $this->postJson(self::READ, ['keys' => [$this->key($id, '2026-12-10 11:00:00', 'START')]])->assertNoContent(); // idempotent
        $feed = $this->feed($user);
        $this->assertSame(3, $feed['unread_count']);
        $this->assertSame(1, NotificationRead::where('user_id', $user->id)->count());
        $read = collect($feed['items'])->keyBy('trigger');
        $this->assertTrue($read['START']['read']);
        $this->assertFalse($read['END']['read']);

        $this->postJson(self::READ, ['all' => true])->assertNoContent();
        $feed = $this->feed($user);
        $this->assertSame(0, $feed['unread_count']);
        $this->assertSame([true, true, true, true], array_column($feed['items'], 'read'));
        $this->assertTrue($user->fresh()->notifications_read_before->equalTo($this->now));

        // A trigger that fires later is unread again.
        Carbon::setTestNow($this->now->copy()->addMinutes(31));
        $this->event('2026-12-10 12:50:00', null); // BEFORE_30 fires at 12:20, after the 12:00 cut-off
        $this->assertSame(1, $this->feed($user)['unread_count']);
    }

    public function test_unknown_future_and_foreign_keys_are_ignored(): void
    {
        $user = $this->oldUser();
        $other = $this->oldUser();
        $future = $this->event('2026-12-20 10:00:00');
        $own = $this->event('2026-12-10 11:00:00');
        $session = $this->courseWithSession($other, '2026-12-10 11:00:00', '2026-12-10 11:30:00');

        $this->actingAs($user)->postJson(self::READ, ['keys' => [
            $this->key('event:'.$future->public_id, '2026-12-20 10:00:00', 'START'), 'nonsense', $this->key('event:ZZZZZZZZZZZZZZZZZZZZZZZZZZ', '2026-12-10 11:00:00', 'START'),
            $this->key('session:'.$session->id, '2026-12-10 11:00:00', 'START'), $this->key('event:'.$own->public_id, '2026-12-10 11:00:00', 'BOGUS'),
            'event:'.$own->public_id.':START', // old key format without the start token
        ]])->assertNoContent();
        $this->assertSame(0, NotificationRead::count());

        $this->postJson(self::READ, ['keys' => [$this->key('event:'.$own->public_id, '2026-12-10 11:00:00', 'START')]])->assertNoContent();
        $this->assertSame(1, NotificationRead::count());
    }

    public function test_read_state_is_isolated_per_user(): void
    {
        $a = $this->oldUser();
        $b = $this->oldUser();
        $event = $this->event('2026-12-10 11:00:00');

        $this->actingAs($a)->postJson(self::READ, ['all' => true])->assertNoContent();
        $this->postJson(self::READ, ['keys' => [$this->key('event:'.$event->public_id, '2026-12-10 11:00:00', 'START')]])->assertNoContent();
        $this->assertSame(0, $this->feed($a)['unread_count']);
        $this->assertSame(3, $this->feed($b)['unread_count']);
        $this->assertNull($b->fresh()->notifications_read_before);
        $this->assertSame(0, NotificationRead::where('user_id', $b->id)->count());
    }

    public function test_read_request_validation(): void
    {
        $this->actingAs($this->oldUser());
        $this->postJson(self::READ, [])->assertStatus(422)->assertJsonValidationErrors('keys');
        $this->postJson(self::READ, ['keys' => []])->assertStatus(422);
        $this->postJson(self::READ, ['keys' => array_map(fn ($i) => "k$i", range(1, 101))])->assertStatus(422)->assertJsonValidationErrors('keys');
        $this->postJson(self::READ, ['keys' => [str_repeat('x', 81)]])->assertStatus(422)->assertJsonValidationErrors('keys.0');
        $this->postJson(self::READ, ['keys' => 'abc'])->assertStatus(422);
        $this->postJson(self::READ, ['all' => 'maybe'])->assertStatus(422)->assertJsonValidationErrors('all');
        $this->postJson(self::READ, ['keys' => array_map(fn ($i) => "k$i", range(1, 100))])->assertNoContent();
    }

    public function test_notifications_query_count_is_constant(): void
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
        $this->event('2026-12-10 11:00:00');
        $this->publishedExam('2026-12-10 11:00:00');
        $this->courseWithSession($user, '2026-12-10 11:00:00', '2026-12-10 11:30:00');
        $few = $measure();
        for ($i = 0; $i < 6; $i++) {
            $this->event('2026-12-10 10:00:00', '2026-12-10 10:30:00');
            $this->publishedExam('2026-12-10 10:00:00');
            $this->courseWithSession($user, '2026-12-10 10:00:00', '2026-12-10 10:30:00');
        }
        $this->assertSame($few, $measure());
    }

    public function test_late_created_item_has_no_before_notifications(): void
    {
        $user = $this->oldUser();
        // Created now (12:00) for 12:10: BEFORE_30 (11:40) and BEFORE_15 (11:55) would be false news.
        $late = $this->event('2026-12-10 12:10:00', '2026-12-10 13:00:00', ['created_at' => $this->now, 'updated_at' => $this->now]);
        $this->assertSame([], $this->fired($this->feed($user), 'event:'.$late->public_id));

        Carbon::setTestNow($this->now->copy()->addMinutes(10)); // START fires normally
        $this->assertSame(['START'], array_keys($this->fired($this->feed($user), 'event:'.$late->public_id)));

        // Known 20 minutes ahead: BEFORE_15 (11:55) is on or after known_at (11:50), BEFORE_30 (11:40) is not.
        Carbon::setTestNow($this->now);
        $mid = $this->event('2026-12-10 12:10:00', null, ['created_at' => '2026-12-10 11:50:00', 'updated_at' => '2026-12-10 11:50:00']);
        $this->assertSame(['BEFORE_15'], array_keys($this->fired($this->feed($user), 'event:'.$mid->public_id)));
    }

    public function test_late_exam_edit_and_late_enrollment_suppress_before_notices(): void
    {
        $user = $this->oldUser();
        $exam = $this->publishedExam('2026-12-10 12:10:00', '2026-12-10 13:00:00');
        $exam->forceFill(['schedule_changed_at' => $this->now])->saveQuietly(); // scheduled just now
        $this->assertSame([], $this->fired($this->feed($user), 'exam:'.$exam->public_id));

        // Enrolled 5 minutes before the session: BEFORE_30 / BEFORE_15 never fire for this user, START does.
        $session = $this->courseWithSession($user, '2026-12-10 12:30:00', '2026-12-10 13:30:00');
        $session->course->enrollments()->update(['enrolled_at' => '2026-12-10 12:25:00']);
        Carbon::setTestNow(Carbon::parse('2026-12-10 12:31:00', 'UTC'));
        $this->assertSame(['START'], array_keys($this->fired($this->feed($user), 'session:'.$session->id)));

        // Another user enrolled long ago still gets the early notices.
        $other = $this->oldUser();
        CourseEnrollment::create(['user_id' => $other->id, 'course_id' => $session->course_id, 'enrolled_at' => $this->longAgo()]);
        $this->assertEqualsCanonicalizing(['BEFORE_30', 'BEFORE_15', 'START'], array_keys($this->fired($this->feed($other), 'session:'.$session->id)));
    }

    public function test_rescheduled_item_gets_fresh_keys_and_old_read_marks_do_not_hide_them(): void
    {
        $user = $this->oldUser();
        $event = $this->event('2026-12-10 11:00:00');
        $old = $this->key('event:'.$event->public_id, '2026-12-10 11:00:00', 'START');
        $this->actingAs($user)->postJson(self::READ, ['keys' => [$old]])->assertNoContent();
        $this->assertSame(2, $this->feed($user)['unread_count']); // BEFORE_30, BEFORE_15 still unread

        $event->update(['starts_at' => '2026-12-10 11:30:00', 'ends_at' => null]);
        $new = $this->key('event:'.$event->public_id, '2026-12-10 11:30:00', 'START');
        $this->assertNotSame($old, $new);
        $items = collect($this->feed($user)['items'])->keyBy('key');
        $this->assertArrayNotHasKey($old, $items->all());
        $this->assertFalse($items[$new]['read'], 'the read mark of the old time does not hide the new START');
        $this->assertLessThanOrEqual(80, strlen($new));
    }

    public function test_all_day_events_only_notify_at_start(): void
    {
        $user = $this->oldUser();
        $day = $this->event('2026-12-09 17:00:00', '2026-12-10 16:59:59', ['all_day' => true]);
        $feed = $this->feed($user);
        $this->assertSame(['START'], array_column($feed['items'], 'trigger'));
        $this->assertSame(1, $feed['unread_count']);
        $this->assertTrue($feed['items'][0]['all_day']);

        Carbon::setTestNow(Carbon::parse('2026-12-11 00:00:00', 'UTC')); // after its end: still no END
        $this->assertSame(['START'], array_column($this->feed($user)['items'], 'trigger'));
    }

    public function test_rewards_are_listed_and_can_be_marked_read_but_plain_xp_is_not(): void
    {
        $user = $this->oldUser();
        DB::table('user_badges')->insert(['user_id' => $user->id, 'badge_key' => 'streak_7', 'awarded_at' => '2026-12-10 10:00:00']);
        DB::table('user_quests')->insert([
            ['user_id' => $user->id, 'quest_key' => 'review_10', 'period_key' => '2026-12-10', 'progress' => 10, 'target' => 10, 'completed_at' => '2026-12-10 09:00:00'],
            ['user_id' => $user->id, 'quest_key' => 'play_game', 'period_key' => '2026-12-10', 'progress' => 0, 'target' => 1, 'completed_at' => null],
        ]);
        // 90 XP before the window, then 20 more: level 2 starts at 100. A last small gain changes no level.
        $ledger = fn (string $key, int $delta, string $at) => DB::table('xp_ledger')->insert(['user_id' => $user->id, 'event_type' => 'REVIEW',
            'source_ref' => $key, 'delta' => $delta, 'dedupe_key' => $key, 'day_key' => substr($at, 0, 10), 'created_at' => $at]);
        $ledger('a', 90, '2026-11-01 10:00:00');
        $ledger('b', 20, '2026-12-10 08:00:00');
        $ledger('c', 1, '2026-12-10 11:00:00');
        DB::table('user_gamification')->insert(['user_id' => $user->id, 'xp_total' => 111, 'level' => 2]);

        $feed = $this->feed($user);

        $this->assertSame(['badge:streak_7', 'quest:review_10:2026-12-10', 'level:2'], array_column($feed['items'], 'key'));
        $this->assertSame(3, $feed['unread_count']);
        $this->assertSame(['key' => 'level:2', 'kind' => 'level', 'trigger' => 'EARNED', 'item_title' => '2', 'fired_at' => '2026-12-10T08:00:00+00:00',
            'starts_at' => '2026-12-10T08:00:00+00:00', 'ends_at' => null, 'all_day' => false, 'link' => '/dashboard/quests', 'read' => false], $feed['items'][2]);

        $this->postJson(self::READ, ['keys' => ['badge:streak_7']])->assertStatus(204);
        $this->assertSame(2, $this->feed($user)['unread_count']);
    }
}
