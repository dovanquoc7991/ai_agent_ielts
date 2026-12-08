<?php

namespace Tests\Feature\Schedule;

use App\Models\Course;
use App\Models\CourseEnrollment;
use App\Models\Event;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * `schedule_changed_at` through the real write paths (ADR-019, DRAFT): editing text keeps "before" notices that are due,
 * changing a time suppresses the ones that would arrive late.
 */
class ScheduleChangeTest extends ScheduleTestCase
{
    private User $admin;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->admin()->create();
        $this->user = $this->oldUser();
    }

    /** @return list<string> fired triggers of one item, sorted */
    private function triggers(string $itemId): array
    {
        $items = $this->actingAs($this->user)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');
        $out = array_values(array_map(fn ($i) => $i['trigger'], array_filter($items, fn ($i) => str_starts_with($i['key'], $itemId.':'))));
        sort($out);

        return $out;
    }

    private function at(string $time): void
    {
        Carbon::setTestNow(Carbon::parse($time, 'UTC'));
    }

    public function test_events(): void
    {
        $this->actingAs($this->admin);
        $id = $this->postJson('/api/v1/admin/events', ['title' => 'Talk', 'starts_at' => '2026-12-10T14:00:00Z', 'ends_at' => '2026-12-10T15:00:00Z'])
            ->assertCreated()->json('data.id');
        $changedAt = fn () => Event::where('public_id', $id)->firstOrFail()->schedule_changed_at->toIso8601String();
        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt());

        // Text edit with the same instants in another offset: nothing is re-scheduled.
        $this->at('2026-12-10 13:50:00');
        $this->actingAs($this->admin)->patchJson("/api/v1/admin/events/$id", ['description' => 'Room 2', 'starts_at' => '2026-12-10T21:00:00+07:00', 'ends_at' => '2026-12-10T22:00:00+07:00'])->assertOk();
        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt());
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], $this->triggers("event:$id"));

        $this->actingAs($this->admin)->patchJson("/api/v1/admin/events/$id", ['starts_at' => '2026-12-10T14:05:00Z'])->assertOk();
        $this->assertSame('2026-12-10T13:50:00+00:00', $changedAt());
        $this->assertSame(['BEFORE_15'], $this->triggers("event:$id"), 'BEFORE_30 (13:35) is older than the change, BEFORE_15 (13:50) is not');

        // An end-only change counts too.
        $this->at('2026-12-10 13:55:00');
        $this->actingAs($this->admin)->patchJson("/api/v1/admin/events/$id", ['ends_at' => '2026-12-10T15:30:00Z'])->assertOk();
        $this->assertSame('2026-12-10T13:55:00+00:00', $changedAt());
        $this->assertSame([], $this->triggers("event:$id"));
    }

    public function test_exam_schedule(): void
    {
        $exam = $this->publishedExam(null);
        $put = fn (string $start, string $end) => $this->actingAs($this->admin)
            ->putJson("/api/v1/admin/exam-sets/{$exam->public_id}/schedule", ['scheduled_start_at' => $start, 'scheduled_end_at' => $end])->assertOk();

        $put('2026-12-10T14:00:00Z', '2026-12-10T15:00:00Z');
        $this->assertSame('2026-12-10T12:00:00+00:00', $exam->fresh()->schedule_changed_at->toIso8601String());

        $this->at('2026-12-10 13:50:00');
        $put('2026-12-10T21:00:00+07:00', '2026-12-10T22:00:00+07:00'); // same instants
        $exam->fresh()->update(['title' => 'Renamed']);
        $this->assertSame('2026-12-10T12:00:00+00:00', $exam->fresh()->schedule_changed_at->toIso8601String());
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], $this->triggers('exam:'.$exam->public_id));

        $put('2026-12-10T14:02:00Z', '2026-12-10T15:00:00Z');
        $this->assertSame('2026-12-10T13:50:00+00:00', $exam->fresh()->schedule_changed_at->toIso8601String());
        $this->assertSame([], $this->triggers('exam:'.$exam->public_id));
    }

    public function test_course_sessions(): void
    {
        $this->actingAs($this->admin);
        $a = ['title' => 'A', 'starts_at' => '2026-12-10T14:00:00Z', 'ends_at' => '2026-12-10T15:00:00Z'];
        $b = ['title' => 'B', 'starts_at' => '2026-12-10T14:10:00Z', 'ends_at' => '2026-12-10T15:00:00Z'];
        $res = $this->postJson('/api/v1/admin/courses', ['title' => 'Lab', 'status' => 'PUBLISHED', 'sessions' => [$a, $b]])->assertCreated();
        $courseId = $res->json('data.id');
        [$idA, $idB] = array_column($res->json('data.sessions'), 'id');
        $course = Course::where('public_id', $courseId)->firstOrFail();
        CourseEnrollment::create(['user_id' => $this->user->id, 'course_id' => $course->id, 'enrolled_at' => now()]);
        $changedAt = fn (int $id) => $course->sessions()->whereKey($id)->firstOrFail()->schedule_changed_at->toIso8601String();
        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt($idA));

        $this->at('2026-12-10 13:56:00');
        $this->actingAs($this->admin)->patchJson("/api/v1/admin/courses/$courseId", ['sessions' => [
            ['id' => $idA, 'title' => 'A renamed'] + $a,
            ['id' => $idB, 'starts_at' => '2026-12-10T14:12:00Z'] + $b,
            ['title' => 'C'] + $a,
        ]])->assertOk();

        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt($idA), 'unchanged times keep the value');
        $this->assertSame('2026-12-10T13:56:00+00:00', $changedAt($idB));
        $idC = $course->sessions()->where('title', 'C')->value('id');
        $this->assertSame('2026-12-10T13:56:00+00:00', $changedAt($idC), 'a new row is stamped');
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], $this->triggers("session:$idA"));
        $this->assertSame([], $this->triggers("session:$idB"), 'BEFORE_30 (13:42) is older than the change');
        $this->at('2026-12-10 13:57:00');
        $this->assertSame(['BEFORE_15'], $this->triggers("session:$idB"));
        $this->assertSame([], $this->triggers("session:$idC"));
    }

    public function test_reactivated_event_has_no_late_before_notices(): void
    {
        $event = $this->event('2026-12-10 12:10:00', '2026-12-10 13:00:00', ['status' => 'CANCELLED']);
        $patch = fn (array $body) => $this->actingAs($this->admin)->patchJson("/api/v1/admin/events/{$event->public_id}", $body)->assertOk();

        $patch(['status' => 'ACTIVE']);
        $this->assertSame([], $this->triggers('event:'.$event->public_id));

        // Re-sending ACTIVE for an active event is not a new activation.
        $this->at('2026-12-10 12:05:00');
        $patch(['status' => 'ACTIVE', 'title' => 'Renamed']);
        $this->assertSame('2026-12-10T12:00:00+00:00', $event->fresh()->schedule_changed_at->toIso8601String());
    }

    public function test_course_published_late_has_no_late_before_notices(): void
    {
        $session = $this->courseWithSession($this->user, '2026-12-10 12:10:00', '2026-12-10 13:00:00', ['status' => 'DRAFT']);
        $url = '/api/v1/admin/courses/'.$session->course->public_id;

        $this->actingAs($this->admin)->patchJson($url, ['status' => 'PUBLISHED'])->assertOk();
        $this->assertSame([], $this->triggers('session:'.$session->id));

        $this->at('2026-12-10 12:05:00');
        $this->actingAs($this->admin)->patchJson($url, ['status' => 'PUBLISHED', 'title' => 'Renamed'])->assertOk();
        $this->assertSame('2026-12-10T12:00:00+00:00', $session->fresh()->schedule_changed_at->toIso8601String());
    }

    public function test_study_sessions(): void
    {
        $this->actingAs($this->user);
        $id = $this->postJson('/api/v1/me/study-sessions', ['title' => 'Drill', 'starts_at' => '2026-12-10T14:00:00Z', 'ends_at' => '2026-12-10T15:00:00Z'])
            ->assertCreated()->json('data.id');
        $changedAt = fn () => $this->user->studySessions()->where('public_id', $id)->firstOrFail()->schedule_changed_at->toIso8601String();
        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt());

        $this->at('2026-12-10 13:50:00');
        $this->patchJson("/api/v1/me/study-sessions/$id", ['title' => 'Drill 2', 'notes' => 'x', 'starts_at' => '2026-12-10T21:00:00+07:00'])->assertOk();
        $this->assertSame('2026-12-10T12:00:00+00:00', $changedAt());
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], $this->triggers("study:$id"));

        $this->patchJson("/api/v1/me/study-sessions/$id", ['starts_at' => '2026-12-10T14:02:00Z'])->assertOk();
        $this->assertSame('2026-12-10T13:50:00+00:00', $changedAt());
        $this->assertSame([], $this->triggers("study:$id"));
    }
}
