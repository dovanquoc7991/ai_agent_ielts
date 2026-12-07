<?php

namespace Tests\Feature\Admin;

use App\Enums\PublicationStatus;
use App\Models\Course;
use App\Models\CourseEnrollment;
use App\Models\CourseSession;
use App\Models\Event;
use App\Models\ExamSet;
use App\Models\User;
use Illuminate\Support\Carbon;

/** ADR-019 (DRAFT) admin API: events, courses with sessions, exam set schedule and the unified Schedule list. */
class AdminScheduleTest extends AdminTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 12:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function event(array $over = []): array
    {
        return $over + ['title' => 'Open day', 'description' => 'Meet the team', 'starts_at' => '2026-12-20T09:00:00Z', 'ends_at' => '2026-12-20T11:00:00Z', 'all_day' => false];
    }

    private function course(array $over = []): array
    {
        return $over + ['title' => 'Writing Lab', 'description' => 'Task 2', 'status' => 'PUBLISHED', 'sessions' => [
            ['title' => 'Intro', 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T10:00:00Z'],
            ['title' => 'Practice', 'starts_at' => '2026-12-22T09:00:00Z', 'ends_at' => '2026-12-22T10:00:00Z'],
        ]];
    }

    // ---- Authorization -----------------------------------------------------------------------------------------

    public function test_only_admins_reach_the_schedule_endpoints(): void
    {
        $event = Event::factory()->create();
        $urls = [['GET', '/api/v1/admin/schedule'], ['GET', '/api/v1/admin/events'], ['POST', '/api/v1/admin/events'],
            ['PATCH', "/api/v1/admin/events/{$event->public_id}"], ['DELETE', "/api/v1/admin/events/{$event->public_id}"],
            ['GET', '/api/v1/admin/courses'], ['POST', '/api/v1/admin/courses'],
            ['PUT', '/api/v1/admin/exam-sets/'.str_repeat('A', 26).'/schedule']];
        foreach ($urls as [$m, $u]) {
            $this->json($m, $u, [])->assertStatus(401);
        }
        $this->actingAs(User::factory()->create());
        foreach ($urls as [$m, $u]) {
            $this->json($m, $u, [])->assertStatus(403);
        }
        $this->assertSame(1, Event::count());
    }

    // ---- Events ------------------------------------------------------------------------------------------------

    public function test_event_crud_and_audit(): void
    {
        $this->asAdmin();
        $res = $this->postJson('/api/v1/admin/events', $this->event(['title' => '<b>Open</b> day', 'description' => '<script>x</script>Hello']))->assertCreated()
            ->assertJsonPath('data.title', 'Open day')->assertJsonPath('data.description', 'xHello')
            ->assertJsonPath('data.status', 'ACTIVE')->assertJsonPath('data.starts_at', '2026-12-20T09:00:00+00:00')
            ->assertJsonPath('data.all_day', false)
            ->assertJsonStructure(['data' => ['id', 'title', 'description', 'starts_at', 'ends_at', 'all_day', 'status', 'created_at', 'updated_at']]);
        $id = $res->json('data.id');
        $model = Event::where('public_id', $id)->firstOrFail();
        $this->assertSame($this->admin->id, $model->created_by);
        $this->assertSame('Open day', $this->audit('event.created', $model->id)->after['title']);

        $this->getJson("/api/v1/admin/events/$id")->assertOk()->assertJsonPath('data.id', $id);
        $this->patchJson("/api/v1/admin/events/$id", ['title' => 'Renamed', 'status' => 'CANCELLED'])->assertOk()
            ->assertJsonPath('data.title', 'Renamed')->assertJsonPath('data.status', 'CANCELLED');
        $log = $this->audit('event.updated', $model->id);
        $this->assertSame('Open day', $log->before['title']);
        $this->assertSame('CANCELLED', $log->after['status']);

        $this->getJson('/api/v1/admin/events?status=CANCELLED')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 1);
        $this->getJson('/api/v1/admin/events?status=ACTIVE')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/admin/events?q=Renam')->assertJsonCount(1, 'data');

        $this->deleteJson("/api/v1/admin/events/$id")->assertNoContent();
        $this->assertSame('Renamed', $this->audit('event.deleted', $model->id)->before['title']);
        $this->getJson("/api/v1/admin/events/$id")->assertNotFound();
    }

    public function test_event_validation(): void
    {
        $this->asAdmin();
        $url = '/api/v1/admin/events';
        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors(['title', 'starts_at']);
        $this->postJson($url, $this->event(['title' => str_repeat('a', 161)]))->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson($url, $this->event(['title' => '<i></i>']))->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson($url, $this->event(['title' => str_repeat('a', 160)]))->assertCreated();
        $this->postJson($url, $this->event(['description' => str_repeat('a', 2001)]))->assertStatus(422)->assertJsonValidationErrors('description');
        $this->postJson($url, $this->event(['description' => str_repeat('a', 2000)]))->assertCreated();
        $this->postJson($url, $this->event(['starts_at' => 'not-a-date']))->assertStatus(422)->assertJsonValidationErrors('starts_at');
        $this->postJson($url, $this->event(['ends_at' => '2026-12-20T08:59:59Z']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson($url, $this->event(['ends_at' => '2026-12-20T09:00:00Z']))->assertCreated(); // equal is allowed
        $this->postJson($url, $this->event(['ends_at' => null]))->assertCreated()->assertJsonPath('data.ends_at', null);
        $this->postJson($url, $this->event(['status' => 'DONE']))->assertStatus(422)->assertJsonValidationErrors('status');
        $this->postJson($url, $this->event(['all_day' => 'maybe']))->assertStatus(422)->assertJsonValidationErrors('all_day');
    }

    public function test_event_update_checks_order_against_the_stored_values_and_offsets_are_normalised(): void
    {
        $this->asAdmin();
        $id = $this->postJson('/api/v1/admin/events', $this->event())->json('data.id');
        $url = "/api/v1/admin/events/$id";

        $this->patchJson($url, ['ends_at' => '2026-12-20T08:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->patchJson($url, ['starts_at' => '2026-12-20T12:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->patchJson($url, ['starts_at' => '2026-12-20T16:00:00+07:00', 'ends_at' => '2026-12-20T18:00:00+07:00'])->assertOk()
            ->assertJsonPath('data.starts_at', '2026-12-20T09:00:00+00:00')->assertJsonPath('data.ends_at', '2026-12-20T11:00:00+00:00');
        $this->assertSame('2026-12-20 09:00:00', Event::first()->getRawOriginal('starts_at'));
        $this->patchJson($url, ['ends_at' => null])->assertOk()->assertJsonPath('data.ends_at', null);
    }

    public function test_event_and_session_times_need_an_explicit_offset(): void
    {
        $this->asAdmin();
        foreach (['2026-12-20T09:00:00', '2026-12-20 09:00:00', '2026-12-20', '2026-12-20T09:00', 'tomorrow'] as $bad) {
            $this->postJson('/api/v1/admin/events', $this->event(['starts_at' => $bad, 'ends_at' => null]))->assertStatus(422)->assertJsonValidationErrors('starts_at');
            $this->postJson('/api/v1/admin/courses', $this->course(['sessions' => [['title' => 'x', 'starts_at' => $bad, 'ends_at' => '2026-12-25T10:00:00Z']]]))
                ->assertStatus(422)->assertJsonValidationErrors('sessions.0.starts_at');
        }
        $this->postJson('/api/v1/admin/events', $this->event(['ends_at' => '2026-12-20T18:00:00']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson('/api/v1/admin/events', $this->event(['starts_at' => '2026-12-20T16:00:00+07:00', 'ends_at' => '2026-12-20T09:30:00.500Z']))->assertCreated();
        $this->assertSame(1, Event::count());
    }

    // ---- Courses -----------------------------------------------------------------------------------------------

    public function test_course_create_with_sessions_list_and_audit(): void
    {
        $this->asAdmin();
        $res = $this->postJson('/api/v1/admin/courses', $this->course())->assertCreated()
            ->assertJsonPath('data.title', 'Writing Lab')->assertJsonPath('data.status', 'PUBLISHED')
            ->assertJsonPath('data.enrolled_count', 0)->assertJsonPath('data.sessions_count', 2)
            ->assertJsonPath('data.sessions.0.title', 'Intro')->assertJsonPath('data.sessions.1.title', 'Practice')
            ->assertJsonStructure(['data' => ['id', 'title', 'description', 'status', 'enrolled_count', 'sessions_count', 'sessions' => [['id', 'title', 'starts_at', 'ends_at']], 'created_at', 'updated_at']]);
        $course = Course::where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertCount(2, $this->audit('course.created', $course->id)->after['sessions']);

        $this->postJson('/api/v1/admin/courses', ['title' => 'No sessions'])->assertCreated()
            ->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.sessions', []);

        CourseEnrollment::create(['user_id' => User::factory()->create()->id, 'course_id' => $course->id, 'enrolled_at' => now()]);
        $list = $this->getJson('/api/v1/admin/courses?status=PUBLISHED')->assertOk()->assertJsonCount(1, 'data');
        $list->assertJsonPath('data.0.enrolled_count', 1)->assertJsonPath('data.0.sessions_count', 2);
        $this->getJson('/api/v1/admin/courses/'.$course->public_id)->assertOk()->assertJsonPath('data.enrolled_count', 1);
    }

    public function test_course_update_replaces_sessions_in_one_request(): void
    {
        $this->asAdmin();
        $res = $this->postJson('/api/v1/admin/courses', $this->course())->assertCreated();
        $url = '/api/v1/admin/courses/'.$res->json('data.id');
        [$keep, $drop] = $res->json('data.sessions');

        $out = $this->patchJson($url, ['sessions' => [
            ['id' => $keep['id'], 'title' => 'Intro v2', 'starts_at' => '2026-12-21T09:30:00Z', 'ends_at' => '2026-12-21T10:30:00Z'],
            ['title' => 'Brand new', 'starts_at' => '2026-12-23T09:00:00Z', 'ends_at' => '2026-12-23T10:00:00Z'],
        ]])->assertOk()->assertJsonPath('data.sessions_count', 2);

        $this->assertSame([$keep['id'], 'Intro v2'], [$out->json('data.sessions.0.id'), $out->json('data.sessions.0.title')]);
        $this->assertSame('Brand new', $out->json('data.sessions.1.title'));
        $this->assertNull(CourseSession::find($drop['id']));
        $course = Course::where('public_id', $res->json('data.id'))->first();
        $log = $this->audit('course.updated', $course->id);
        $this->assertCount(2, $log->before['sessions']);
        $this->assertSame('Intro', $log->before['sessions'][0]['title']);
        $this->assertSame('Intro v2', $log->after['sessions'][0]['title']);

        // Omitting `sessions` leaves them alone; an empty list removes all.
        $this->patchJson($url, ['title' => 'Renamed'])->assertOk()->assertJsonPath('data.sessions_count', 2);
        $this->patchJson($url, ['status' => 'ARCHIVED', 'sessions' => []])->assertOk()->assertJsonPath('data.sessions_count', 0)->assertJsonPath('data.status', 'ARCHIVED');
    }

    public function test_course_validation(): void
    {
        $this->asAdmin();
        $url = '/api/v1/admin/courses';
        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson($url, $this->course(['status' => 'LIVE']))->assertStatus(422)->assertJsonValidationErrors('status');
        $this->postJson($url, $this->course(['title' => str_repeat('a', 161)]))->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson($url, $this->course(['sessions' => [['title' => 'x', 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T09:00:00Z']]]))
            ->assertStatus(422)->assertJsonValidationErrors('sessions.0.ends_at');
        $this->postJson($url, $this->course(['sessions' => [['title' => 'x', 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T08:00:00Z']]]))
            ->assertStatus(422)->assertJsonValidationErrors('sessions.0.ends_at');
        $this->postJson($url, $this->course(['sessions' => [['starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T10:00:00Z']]]))
            ->assertStatus(422)->assertJsonValidationErrors('sessions.0.title');
        $this->postJson($url, $this->course(['sessions' => [['title' => str_repeat('a', 161), 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T10:00:00Z']]]))
            ->assertStatus(422)->assertJsonValidationErrors('sessions.0.title');

        $many = fn (int $n) => array_map(fn ($i) => ['title' => "S$i", 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T10:00:00Z'], range(1, $n));
        $this->postJson($url, $this->course(['sessions' => $many(101)]))->assertStatus(422)->assertJsonValidationErrors('sessions');
        $this->postJson($url, $this->course(['sessions' => $many(100)]))->assertCreated()->assertJsonPath('data.sessions_count', 100);
    }

    public function test_session_ids_must_belong_to_the_course(): void
    {
        $this->asAdmin();
        $a = $this->postJson('/api/v1/admin/courses', $this->course())->json('data');
        $b = $this->postJson('/api/v1/admin/courses', $this->course(['title' => 'Other']))->json('data');

        $this->patchJson('/api/v1/admin/courses/'.$a['id'], ['sessions' => [
            ['id' => $b['sessions'][0]['id'], 'title' => 'steal', 'starts_at' => '2026-12-21T09:00:00Z', 'ends_at' => '2026-12-21T10:00:00Z'],
        ]])->assertStatus(422)->assertJsonValidationErrors('sessions.0.id');
        $this->assertSame('Intro', CourseSession::find($b['sessions'][0]['id'])->title);
        $this->assertSame(2, CourseSession::where('course_id', Course::where('public_id', $a['id'])->value('id'))->count(), 'nothing changed (rolled back)');
    }

    public function test_course_delete_is_a_soft_delete_and_hides_it_from_learners(): void
    {
        $this->asAdmin();
        $id = $this->postJson('/api/v1/admin/courses', $this->course())->json('data.id');
        $model = Course::where('public_id', $id)->first();

        $this->deleteJson("/api/v1/admin/courses/$id")->assertNoContent();
        $this->assertSoftDeleted('courses', ['id' => $model->id]);
        $this->assertSame('Writing Lab', $this->audit('course.deleted', $model->id)->before['title']);
        $this->getJson("/api/v1/admin/courses/$id")->assertNotFound();
        $this->getJson('/api/v1/admin/courses')->assertJsonCount(0, 'data');
        $this->actingAs(User::factory()->create())->getJson('/api/v1/courses')->assertJsonCount(0, 'data');
    }

    // ---- Exam schedule -----------------------------------------------------------------------------------------

    public function test_exam_set_schedule_update_and_audit_for_any_status(): void
    {
        $this->asAdmin();
        $set = ExamSet::factory()->create(['status' => PublicationStatus::DRAFT]);
        $url = "/api/v1/admin/exam-sets/{$set->public_id}/schedule";

        $this->putJson($url, ['scheduled_start_at' => '2026-12-20T09:00:00Z', 'scheduled_end_at' => '2026-12-20T11:00:00Z'])->assertOk()
            ->assertJsonPath('data.scheduled_start_at', '2026-12-20T09:00:00+00:00')->assertJsonPath('data.scheduled_end_at', '2026-12-20T11:00:00+00:00');
        $log = $this->audit('exam_set.schedule_updated', $set->id);
        $this->assertNull($log->before['scheduled_start_at']);
        $this->assertSame('2026-12-20T09:00:00+00:00', $log->after['scheduled_start_at']);

        $this->putJson($url, ['scheduled_start_at' => '2026-12-25T09:00:00Z', 'scheduled_end_at' => null])->assertOk()->assertJsonPath('data.scheduled_end_at', null);
        $this->assertSame('2026-12-20T11:00:00+00:00', $this->audit('exam_set.schedule_updated', $set->id)->before['scheduled_end_at']);
        $this->putJson($url, ['scheduled_start_at' => null, 'scheduled_end_at' => null])->assertOk();
        $this->assertNull($set->fresh()->scheduled_start_at);

        $this->getJson("/api/v1/admin/exam-sets/{$set->public_id}")->assertOk()->assertJsonPath('data.scheduled_start_at', null)->assertJsonStructure(['data' => ['scheduled_start_at', 'scheduled_end_at']]);
        $this->getJson('/api/v1/admin/exam-sets')->assertJsonStructure(['data' => [['scheduled_start_at', 'scheduled_end_at']]]);
    }

    public function test_exam_set_schedule_validation(): void
    {
        $this->asAdmin();
        $set = ExamSet::factory()->create();
        $url = "/api/v1/admin/exam-sets/{$set->public_id}/schedule";

        $this->putJson($url, [])->assertStatus(422)->assertJsonValidationErrors(['scheduled_start_at', 'scheduled_end_at']);
        $this->putJson($url, ['scheduled_start_at' => null, 'scheduled_end_at' => '2026-12-20T09:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('scheduled_start_at');
        $this->putJson($url, ['scheduled_start_at' => null, 'scheduled_end_at' => null])->assertOk(); // clearing both is fine
        $this->putJson($url, ['scheduled_start_at' => '2026-12-20T09:00:00', 'scheduled_end_at' => null])->assertStatus(422)->assertJsonValidationErrors('scheduled_start_at');
        $this->putJson($url, ['scheduled_start_at' => '2026-12-20', 'scheduled_end_at' => null])->assertStatus(422)->assertJsonValidationErrors('scheduled_start_at');
        $this->putJson($url, ['scheduled_start_at' => 'x', 'scheduled_end_at' => null])->assertStatus(422)->assertJsonValidationErrors('scheduled_start_at');
        $this->putJson($url, ['scheduled_start_at' => '2026-12-20T09:00:00Z', 'scheduled_end_at' => '2026-12-20T09:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('scheduled_end_at');
        $this->putJson($url, ['scheduled_start_at' => '2026-12-20T09:00:00Z', 'scheduled_end_at' => '2026-12-19T09:00:00Z'])->assertStatus(422);
        $this->putJson('/api/v1/admin/exam-sets/'.str_repeat('Z', 26).'/schedule', ['scheduled_start_at' => null, 'scheduled_end_at' => null])->assertNotFound();
        $this->assertNull($set->fresh()->scheduled_start_at);
    }

    // ---- Unified list ------------------------------------------------------------------------------------------

    public function test_unified_schedule_list(): void
    {
        $this->asAdmin();
        $exam = ExamSet::factory()->create(['title' => 'Reading test', 'status' => PublicationStatus::PUBLISHED, 'scheduled_start_at' => '2026-12-21 09:00:00', 'scheduled_end_at' => '2026-12-21 11:00:00']);
        ExamSet::factory()->create(['title' => 'Unscheduled']);
        $event = Event::factory()->create(['title' => 'Open day', 'starts_at' => '2026-12-25 09:00:00', 'ends_at' => null]);
        $course = Course::factory()->create(['title' => 'Writing Lab']);
        CourseSession::factory()->create(['course_id' => $course->id, 'starts_at' => '2026-12-22 09:00:00', 'ends_at' => '2026-12-22 10:00:00']);
        CourseSession::factory()->create(['course_id' => $course->id, 'starts_at' => '2026-12-23 09:00:00', 'ends_at' => '2026-12-23 10:30:00']);
        CourseEnrollment::create(['user_id' => User::factory()->create()->id, 'course_id' => $course->id, 'enrolled_at' => now()]);
        $gone = Course::factory()->create(['title' => 'Deleted']);
        CourseSession::factory()->create(['course_id' => $gone->id]);
        $gone->delete();

        $res = $this->getJson('/api/v1/admin/schedule')->assertOk()->assertJsonPath('meta.total', 3);
        $this->assertSame([
            ['type' => 'EVENT', 'id' => $event->public_id, 'title' => 'Open day', 'starts_at' => '2026-12-25T09:00:00+00:00', 'ends_at' => null, 'status' => 'ACTIVE', 'extra' => []],
            ['type' => 'COURSE', 'id' => $course->public_id, 'title' => 'Writing Lab', 'starts_at' => '2026-12-22T09:00:00+00:00', 'ends_at' => '2026-12-23T10:30:00+00:00', 'status' => 'PUBLISHED', 'extra' => ['sessions_count' => 2, 'enrolled_count' => 1]],
            ['type' => 'EXAM', 'id' => $exam->public_id, 'title' => 'Reading test', 'starts_at' => '2026-12-21T09:00:00+00:00', 'ends_at' => '2026-12-21T11:00:00+00:00', 'status' => 'PUBLISHED', 'extra' => ['skill' => 'READING', 'kind' => 'PART_TEST']],
        ], $res->json('data'));

        $this->getJson('/api/v1/admin/schedule?type=COURSE')->assertJsonCount(1, 'data')->assertJsonPath('data.0.type', 'COURSE');
        $this->getJson('/api/v1/admin/schedule?type=EXAM&status=DRAFT')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/admin/schedule?status=PUBLISHED')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/admin/schedule?per_page=2&page=2')->assertJsonCount(1, 'data')->assertJsonPath('meta.last_page', 2)->assertJsonPath('data.0.type', 'EXAM');
        $this->getJson('/api/v1/admin/schedule?type=BOGUS')->assertStatus(422)->assertJsonValidationErrors('type');
    }

    public function test_course_without_sessions_is_listed_last_with_null_times(): void
    {
        $this->asAdmin();
        Event::factory()->create(['starts_at' => '2026-12-25 09:00:00']);
        $course = Course::factory()->draft()->create(['title' => 'Empty']);

        $data = $this->getJson('/api/v1/admin/schedule')->assertOk()->json('data');
        $this->assertSame(['EVENT', 'COURSE'], array_column($data, 'type'));
        $this->assertSame([$course->public_id, null, null, 'DRAFT'], [$data[1]['id'], $data[1]['starts_at'], $data[1]['ends_at'], $data[1]['status']]);
        $this->assertSame(['sessions_count' => 0, 'enrolled_count' => 0], $data[1]['extra']);
    }
}
