<?php

namespace App\Services\Schedule;

use App\Enums\CourseStatus;
use App\Models\Course;
use App\Models\CourseSession;
use App\Models\ExamSet;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Admin side of the schedule (ADR-019, DRAFT): courses with nested sessions, exam set schedule, unified list. */
class ScheduleAdminService
{
    /** Request input to the application time zone (UTC), because the database stores wall-clock times in it. */
    public static function utc(?string $value): ?Carbon
    {
        return $value === null ? null : Carbon::parse($value)->setTimezone(config('app.timezone'));
    }

    /** @param array<string, mixed> $data validated course fields; `sessions` (already UTC) is optional */
    public function createCourse(array $data, User $actor, Request $request): Course
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $sessions = $data['sessions'] ?? [];
            unset($data['sessions']);
            $course = Course::create($data + ['status' => 'DRAFT', 'created_by' => $actor->id]);
            $this->syncSessions($course, $sessions);
            $course->load('sessions');
            AuditLogger::recordFor('course.created', $course, $actor, $this->snap($course), request: $request);

            return $course;
        });
    }

    /** `sessions` replaces the whole list when present (rows with an `id` update, new rows insert, the rest are removed). */
    public function updateCourse(Course $course, array $data, User $actor, Request $request): Course
    {
        return DB::transaction(function () use ($course, $data, $actor, $request) {
            $before = $this->snap($course->load('sessions'));
            $sessions = $data['sessions'] ?? null;
            unset($data['sessions']);
            $course->fill($data);
            $becomesVisible = $course->isDirty('status') && $course->status === CourseStatus::PUBLISHED;
            $course->save();
            if ($sessions !== null) {
                $this->syncSessions($course, $sessions);
            }
            if ($becomesVisible) {
                // Sessions count as new, so "before" notices that passed while the course was hidden stay out.
                CourseSession::query()->where('course_id', $course->id)->update(['schedule_changed_at' => now()]);
            }
            $course->unsetRelation('sessions')->load('sessions');
            AuditLogger::recordFor('course.updated', $course, $actor, $this->snap($course), $before, $request);

            return $course;
        });
    }

    public function deleteCourse(Course $course, User $actor, Request $request): void
    {
        DB::transaction(function () use ($course, $actor, $request) {
            $before = $this->snap($course->load('sessions'));
            $course->delete(); // soft delete; sessions and enrollments stay but are unreachable through Course
            AuditLogger::recordFor('course.deleted', $course, $actor, [], $before, $request);
        });
    }

    /** PUT /admin/exam-sets/{id}/schedule: allowed for any status; both values may be null (clears the schedule). */
    public function updateExamSchedule(ExamSet $set, ?Carbon $start, ?Carbon $end, User $actor, Request $request): ExamSet
    {
        return DB::transaction(function () use ($set, $start, $end, $actor, $request) {
            $snap = fn (ExamSet $s) => [
                'scheduled_start_at' => $s->scheduled_start_at?->toIso8601String(),
                'scheduled_end_at' => $s->scheduled_end_at?->toIso8601String(),
            ];
            $before = $snap($set);
            $set->forceFill(['scheduled_start_at' => $start, 'scheduled_end_at' => $end]);
            if ($set->isDirty(['scheduled_start_at', 'scheduled_end_at'])) {
                $set->forceFill(['schedule_changed_at' => now()]);
            }
            $set->save();
            AuditLogger::recordFor('exam_set.schedule_updated', $set, $actor, $snap($set->refresh()), $before, $request);

            return $set;
        });
    }

    /**
     * Unified admin list of exam schedules, courses (by first session) and events, newest start first. One UNION query
     * paginated in the database. Courses without sessions have a null start and sort last.
     *
     * @return LengthAwarePaginator<object> raw rows: type, id, title, starts_at, ends_at, status, skill, kind, sessions_count, enrolled_count
     */
    public function unifiedList(?string $type, ?string $status, int $perPage): LengthAwarePaginator
    {
        $queries = [];
        if ($type === null || $type === 'EXAM') {
            $queries[] = DB::table('exam_sets')->whereNotNull('scheduled_start_at')->selectRaw(
                "'EXAM' as type, public_id as id, title, scheduled_start_at as starts_at, scheduled_end_at as ends_at, status, skill, kind, null as sessions_count, null as enrolled_count",
            );
        }
        if ($type === null || $type === 'COURSE') {
            $queries[] = DB::table('courses')->whereNull('deleted_at')->selectRaw(
                "'COURSE' as type, public_id as id, title, (select min(s.starts_at) from course_sessions s where s.course_id = courses.id) as starts_at, (select max(s.ends_at) from course_sessions s where s.course_id = courses.id) as ends_at, status, null as skill, null as kind, (select count(*) from course_sessions s where s.course_id = courses.id) as sessions_count, (select count(*) from course_enrollments e where e.course_id = courses.id) as enrolled_count",
            );
        }
        if ($type === null || $type === 'EVENT') {
            $queries[] = DB::table('events')->selectRaw(
                "'EVENT' as type, public_id as id, title, starts_at, ends_at, status, null as skill, null as kind, null as sessions_count, null as enrolled_count",
            );
        }
        $union = array_shift($queries);
        foreach ($queries as $q) {
            $union->unionAll($q);
        }

        return DB::query()->fromSub($union, 'u')
            ->when($status !== null, fn ($q) => $q->where('status', $status))
            ->orderByDesc('starts_at')->orderBy('id')
            ->paginate($perPage);
    }

    /** @return array<string, mixed> one row of the unified list */
    public static function presentRow(object $r): array
    {
        $iso = fn (?string $v) => $v === null ? null : Carbon::parse($v)->toIso8601String();

        return [
            'type' => $r->type,
            'id' => $r->id,
            'title' => $r->title,
            'starts_at' => $iso($r->starts_at),
            'ends_at' => $iso($r->ends_at),
            'status' => $r->status,
            'extra' => match ($r->type) {
                'EXAM' => ['skill' => $r->skill, 'kind' => $r->kind],
                'COURSE' => ['sessions_count' => (int) $r->sessions_count, 'enrolled_count' => (int) $r->enrolled_count],
                default => (object) [],
            },
        ];
    }

    /** @param list<array<string, mixed>> $sessions */
    private function syncSessions(Course $course, array $sessions): void
    {
        $existing = $course->sessions()->get()->keyBy('id');
        $keep = [];
        foreach (array_values($sessions) as $i => $row) {
            $attrs = ['title' => $row['title'], 'starts_at' => $row['starts_at'], 'ends_at' => $row['ends_at']];
            if (isset($row['id'])) {
                $session = $existing[$row['id']] ?? throw ValidationException::withMessages(["sessions.$i.id" => ['This session does not belong to the course.']]);
                $session->fill($attrs);
            } else {
                $session = $course->sessions()->make($attrs);
            }
            // isDirty compares the date casts as instants (input is already in the application time zone).
            if (! $session->exists || $session->isDirty(['starts_at', 'ends_at'])) {
                $session->forceFill(['schedule_changed_at' => now()]);
            }
            $session->save();
            $keep[] = $session->id;
        }
        CourseSession::query()->where('course_id', $course->id)->whereNotIn('id', $keep)->delete();
    }

    private function snap(Course $course): array
    {
        return [
            'title' => $course->title,
            'description' => $course->description,
            'status' => $course->status->value,
            'sessions' => $course->sessions->map(fn (CourseSession $s) => [
                'id' => $s->id, 'title' => $s->title,
                'starts_at' => $s->starts_at->toIso8601String(), 'ends_at' => $s->ends_at->toIso8601String(),
            ])->values()->all(),
        ];
    }
}
