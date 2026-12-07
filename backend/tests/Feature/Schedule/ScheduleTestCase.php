<?php

namespace Tests\Feature\Schedule;

use App\Enums\PublicationStatus;
use App\Models\Course;
use App\Models\CourseEnrollment;
use App\Models\CourseSession;
use App\Models\Event;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\User;
use Illuminate\Support\Carbon;
use Tests\Feature\Auth\AuthTestCase;

/** Fixed clock (2026-12-10 12:00:00 UTC) and fixtures for the schedule / notification tests (ADR-019, DRAFT). */
abstract class ScheduleTestCase extends AuthTestCase
{
    protected Carbon $now;

    protected function setUp(): void
    {
        parent::setUp();
        $this->now = Carbon::parse('2026-12-10 12:00:00', 'UTC');
        Carbon::setTestNow($this->now);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** A user registered long before the fixed clock, so the registration cut-off never interferes. */
    protected function oldUser(array $attrs = []): User
    {
        return User::factory()->create($attrs + ['created_at' => $this->now->copy()->subDays(60)]);
    }

    protected function event(string $startsAt, ?string $endsAt = null, array $attrs = []): Event
    {
        return Event::factory()->create($attrs + ['starts_at' => $startsAt, 'ends_at' => $endsAt, 'created_at' => $this->longAgo(), 'updated_at' => $this->longAgo()]);
    }

    protected function publishedExam(?string $start, ?string $end = null, array $attrs = []): ExamSet
    {
        $set = ExamSet::factory()->create($attrs + ['status' => PublicationStatus::PUBLISHED, 'scheduled_start_at' => $start, 'scheduled_end_at' => $end, 'created_at' => $this->longAgo(), 'updated_at' => $this->longAgo()]);
        $version = ExamVersion::factory()->create(['exam_set_id' => $set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(), 'content_hash' => hash('sha256', $set->slug)]);
        $set->timestamps = false; // keep the old updated_at: the exam was "known" long ago
        $set->update(['current_version_id' => $version->id]);

        return $set->fresh();
    }

    protected function courseWithSession(User $enrolled, string $startsAt, string $endsAt, array $courseAttrs = []): CourseSession
    {
        $course = Course::factory()->create($courseAttrs);
        CourseEnrollment::create(['user_id' => $enrolled->id, 'course_id' => $course->id, 'enrolled_at' => $this->longAgo()]);

        return CourseSession::factory()->create(['course_id' => $course->id, 'title' => 'Lesson 1', 'starts_at' => $startsAt, 'ends_at' => $endsAt, 'created_at' => $this->longAgo(), 'updated_at' => $this->longAgo()]);
    }

    protected function longAgo(): Carbon
    {
        return $this->now->copy()->subDays(30);
    }

    /** Notification key of an item for a trigger: "{item id}:{base36 epoch of starts_at}:{TRIGGER}". */
    protected function key(string $itemId, string $startsAt, string $trigger): string
    {
        return $itemId.':'.base_convert((string) Carbon::parse($startsAt, 'UTC')->getTimestamp(), 10, 36).':'.$trigger;
    }
}
