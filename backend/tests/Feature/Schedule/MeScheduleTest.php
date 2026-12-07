<?php

namespace Tests\Feature\Schedule;

use App\Enums\EventStatus;
use App\Models\Course;
use App\Models\CourseEnrollment;
use App\Models\CourseSession;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class MeScheduleTest extends ScheduleTestCase
{
    private const URL = '/api/v1/me/schedule';

    private function range(string $from = '2026-12-01', string $to = '2026-12-31'): string
    {
        // Date-only values get midnight UTC; anything else must already be a full ISO instant.
        $iso = fn (string $v) => preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v.'T00:00:00Z' : $v;

        return self::URL.'?from='.urlencode($iso($from)).'&to='.urlencode($iso($to));
    }

    public function test_requires_auth_and_valid_range(): void
    {
        $this->getJson($this->range())->assertStatus(401);
        $this->actingAs($this->oldUser());
        $this->getJson(self::URL)->assertStatus(422)->assertJsonValidationErrors(['from', 'to']);
        $this->getJson($this->range('2026-12-10', '2026-12-10'))->assertStatus(422)->assertJsonValidationErrors('to');
        $this->getJson($this->range('2026-12-10', '2026-12-01'))->assertStatus(422);
        $this->getJson(self::URL.'?from=2026-12-01&to=2026-12-05')->assertStatus(422)->assertJsonValidationErrors(['from', 'to']); // no time zone
        $this->getJson(self::URL.'?from=2026-12-01T00:00:00&to=2026-12-05T00:00:00')->assertStatus(422)->assertJsonValidationErrors(['from', 'to']);
        $this->getJson($this->range('nonsense', '2026-12-01'))->assertStatus(422)->assertJsonValidationErrors('from');
        $this->getJson($this->range('2026-10-01', '2026-12-04'))->assertStatus(422)->assertJsonValidationErrors('to'); // 64 days
        $this->getJson($this->range('2026-10-01', '2026-12-02'))->assertOk(); // 62 days
    }

    public function test_not_onboarded_user_is_refused(): void
    {
        $this->actingAs(User::factory()->notOnboarded()->create());
        $this->getJson($this->range())->assertStatus(403);
    }

    public function test_item_shapes_and_visibility_per_source(): void
    {
        $user = $this->oldUser();
        $event = $this->event('2026-12-12 09:00:00', '2026-12-12 10:00:00', ['title' => 'Mock day', 'description' => 'Bring ID', 'all_day' => false]);
        $exam = $this->publishedExam('2026-12-14 08:00:00', null, ['slug' => 'reading-sprint', 'title' => 'Reading sprint']);
        $session = $this->courseWithSession($user, '2026-12-15 10:00:00', '2026-12-15 11:30:00');
        $session->course->update(['title' => 'Writing Lab', 'description' => 'Task 2']);
        $session->update(['title' => 'Intro']);

        $res = $this->actingAs($user)->getJson($this->range())->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private');
        $data = collect($res->json('data'))->keyBy('id');
        $this->assertCount(3, $data);

        $this->assertSame([
            'id' => 'event:'.$event->public_id, 'kind' => 'event', 'ref_id' => $event->public_id, 'title' => 'Mock day',
            'description' => 'Bring ID', 'starts_at' => '2026-12-12T09:00:00+00:00', 'ends_at' => '2026-12-12T10:00:00+00:00',
            'all_day' => false, 'link' => null,
        ], $data['event:'.$event->public_id]);
        $this->assertSame([
            'id' => 'exam:'.$exam->public_id, 'kind' => 'exam', 'ref_id' => 'reading-sprint', 'title' => 'Reading sprint',
            'description' => null, 'starts_at' => '2026-12-14T08:00:00+00:00', 'ends_at' => null,
            'all_day' => false, 'link' => '/dashboard/exams/reading-sprint',
        ], $data['exam:'.$exam->public_id]);
        $this->assertSame([
            'id' => 'session:'.$session->id, 'kind' => 'course', 'ref_id' => $session->course->public_id, 'title' => 'Writing Lab · Intro',
            'description' => 'Task 2', 'starts_at' => '2026-12-15T10:00:00+00:00', 'ends_at' => '2026-12-15T11:30:00+00:00',
            'all_day' => false, 'link' => null,
        ], $data['session:'.$session->id]);
        $this->assertSame(['event:'.$event->public_id, 'exam:'.$exam->public_id, 'session:'.$session->id], array_column($res->json('data'), 'id'), 'sorted by start');
    }

    public function test_events_are_visible_to_everyone_but_cancelled_ones_are_not(): void
    {
        $this->event('2026-12-12 09:00:00', null, ['title' => 'Open day']);
        $this->event('2026-12-13 09:00:00', null, ['title' => 'Cancelled', 'status' => EventStatus::CANCELLED]);

        foreach ([$this->oldUser(), $this->oldUser()] as $u) {
            $this->actingAs($u)->getJson($this->range())->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Open day');
        }
    }

    public function test_exams_need_a_schedule_and_must_be_published_and_visible(): void
    {
        $user = $this->oldUser();
        $this->publishedExam(null, null, ['title' => 'Unscheduled']);
        $this->publishedExam('2026-12-12 09:00:00', '2026-12-12 11:00:00', ['title' => 'Scheduled']);
        $archived = $this->publishedExam('2026-12-13 09:00:00', null, ['title' => 'Archived']);
        $archived->update(['status' => 'ARCHIVED']);
        $draft = $this->publishedExam('2026-12-14 09:00:00', null, ['title' => 'Draft']);
        $draft->update(['status' => 'DRAFT']);
        $noVersion = $this->publishedExam('2026-12-15 09:00:00', null, ['title' => 'Version archived']);
        $noVersion->currentVersion->update(['status' => 'ARCHIVED']);

        $titles = array_column($this->actingAs($user)->getJson($this->range())->assertOk()->json('data'), 'title');
        $this->assertSame(['Scheduled'], $titles);
    }

    public function test_course_sessions_only_for_enrolled_users_and_published_courses(): void
    {
        $alice = $this->oldUser();
        $bob = $this->oldUser();
        $this->courseWithSession($alice, '2026-12-12 09:00:00', '2026-12-12 10:00:00', ['title' => 'Alice course']);
        $draft = $this->courseWithSession($alice, '2026-12-13 09:00:00', '2026-12-13 10:00:00', ['title' => 'Draft course']);
        $draft->course->update(['status' => 'DRAFT']);
        $gone = $this->courseWithSession($alice, '2026-12-14 09:00:00', '2026-12-14 10:00:00', ['title' => 'Deleted course']);
        $gone->course->delete();

        $this->actingAs($alice)->getJson($this->range())->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Alice course · Lesson 1');
        $this->actingAs($bob)->getJson($this->range())->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_range_overlap_is_half_open(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-09 23:00:00', '2026-12-10 00:00:00', ['title' => 'ends exactly at from']);   // not overlapping
        $this->event('2026-12-09 23:00:00', '2026-12-10 00:00:01', ['title' => 'spans from']);             // overlaps
        $this->event('2026-12-10 23:59:59', '2026-12-11 05:00:00', ['title' => 'starts before to']);       // overlaps
        $this->event('2026-12-11 00:00:00', '2026-12-11 05:00:00', ['title' => 'starts at to']);           // not overlapping
        $this->event('2026-12-10 00:00:00', null, ['title' => 'point at from']);                            // in
        $this->event('2026-12-09 23:59:59', null, ['title' => 'point before from']);                        // out
        $this->event('2026-12-11 00:00:00', null, ['title' => 'point at to']);                              // out

        $titles = array_column($this->actingAs($user)->getJson($this->range('2026-12-10', '2026-12-11'))->assertOk()->json('data'), 'title');
        $this->assertEqualsCanonicalizing(['spans from', 'starts before to', 'point at from'], $titles);
    }

    public function test_range_with_offset_is_interpreted_as_an_instant(): void
    {
        $user = $this->oldUser();
        $this->event('2026-12-10 01:00:00', null, ['title' => 'early']);
        // 2026-12-10T08:00+07:00 == 01:00 UTC.
        $this->actingAs($user)->getJson(self::URL.'?from='.urlencode('2026-12-10T08:00:00+07:00').'&to='.urlencode('2026-12-10T09:00:00+07:00'))
            ->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_query_count_is_constant_regardless_of_item_count(): void
    {
        $user = $this->oldUser();
        $measure = function () use ($user): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAs($user)->getJson($this->range())->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };
        $this->event('2026-12-12 09:00:00');
        $this->publishedExam('2026-12-12 10:00:00');
        $this->courseWithSession($user, '2026-12-12 11:00:00', '2026-12-12 12:00:00');
        $few = $measure();

        for ($i = 0; $i < 6; $i++) {
            $this->event('2026-12-13 09:00:00');
            $this->publishedExam('2026-12-13 10:00:00');
            $course = Course::factory()->create();
            CourseEnrollment::create(['user_id' => $user->id, 'course_id' => $course->id, 'enrolled_at' => now()]);
            CourseSession::factory()->count(2)->create(['course_id' => $course->id, 'starts_at' => '2026-12-13 11:00:00', 'ends_at' => '2026-12-13 12:00:00']);
        }
        $this->assertSame($few, $measure());
    }

    // ---- Courses -----------------------------------------------------------------------------------------------

    public function test_course_list_enroll_and_leave_are_idempotent_and_published_only(): void
    {
        $user = $this->oldUser();
        $other = $this->oldUser();
        $course = Course::factory()->create(['title' => 'A course', 'description' => 'About']);
        CourseSession::factory()->create(['course_id' => $course->id, 'starts_at' => now()->subDay(), 'ends_at' => now()->subDay()->addHour()]);
        CourseSession::factory()->create(['course_id' => $course->id, 'starts_at' => '2026-12-20 09:00:00', 'ends_at' => '2026-12-20 10:00:00']);
        CourseSession::factory()->create(['course_id' => $course->id, 'starts_at' => '2026-12-22 09:00:00', 'ends_at' => '2026-12-22 10:00:00']);
        Course::factory()->draft()->create(['title' => 'Hidden draft']);

        $this->actingAs($user)->getJson('/api/v1/courses')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0', [
                'id' => $course->public_id, 'title' => 'A course', 'description' => 'About', 'enrolled' => false,
                'sessions_count' => 3, 'next_session_at' => '2026-12-20T09:00:00+00:00',
            ]);

        $enroll = "/api/v1/courses/{$course->public_id}/enroll";
        $this->postJson($enroll)->assertNoContent();
        $this->postJson($enroll)->assertNoContent();
        $this->assertSame(1, CourseEnrollment::where('user_id', $user->id)->count());
        $this->getJson('/api/v1/courses')->assertJsonPath('data.0.enrolled', true);
        $this->actingAs($other)->getJson('/api/v1/courses')->assertJsonPath('data.0.enrolled', false);

        $this->actingAs($user)->deleteJson($enroll)->assertNoContent();
        $this->deleteJson($enroll)->assertNoContent();
        $this->assertSame(0, CourseEnrollment::count());
    }

    public function test_enroll_is_404_for_unknown_or_unpublished_courses_and_leave_only_for_missing_or_deleted(): void
    {
        $user = $this->oldUser();
        $draft = Course::factory()->draft()->create();
        $archived = Course::factory()->create(['status' => 'ARCHIVED']);
        $deleted = Course::factory()->create();
        $deleted->delete();

        $this->postJson("/api/v1/courses/{$draft->public_id}/enroll")->assertStatus(401);
        $this->actingAs($user);
        foreach ([$draft->public_id, $archived->public_id, $deleted->public_id, str_repeat('Z', 26)] as $id) {
            $this->postJson("/api/v1/courses/$id/enroll")->assertNotFound();
        }
        foreach ([$deleted->public_id, str_repeat('Z', 26)] as $id) {
            $this->deleteJson("/api/v1/courses/$id/enroll")->assertNotFound();
        }
        $this->assertSame(0, CourseEnrollment::count());
    }

    public function test_a_learner_can_leave_a_course_that_is_no_longer_published(): void
    {
        $user = $this->oldUser();
        foreach (['DRAFT', 'ARCHIVED'] as $status) {
            $course = Course::factory()->create();
            $this->courseEnroll($user, $course);
            $course->update(['status' => $status]);
            $this->actingAs($user)->deleteJson("/api/v1/courses/{$course->public_id}/enroll")->assertNoContent();
            $this->assertSame(0, CourseEnrollment::where('course_id', $course->id)->count());
        }
    }

    private function courseEnroll(User $user, Course $course): void
    {
        CourseEnrollment::create(['user_id' => $user->id, 'course_id' => $course->id, 'enrolled_at' => now()]);
    }
}
