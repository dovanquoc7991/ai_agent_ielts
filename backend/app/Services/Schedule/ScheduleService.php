<?php

namespace App\Services\Schedule;

use App\Models\Course;
use App\Models\CourseEnrollment;
use App\Models\CourseSession;
use App\Models\Event;
use App\Models\ExamSet;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * Schedule items visible to one user (ADR-019, DRAFT): active events (everyone), scheduled exam sets a student can
 * see (published, current version published), and sessions of PUBLISHED courses the user is enrolled in. One query per
 * source, never one per item. Internal item arrays carry Carbon times; `present()` is the API shape.
 *
 * @phpstan-type Item array{id: string, kind: string, ref_id: string, title: string, description: ?string, starts_at: Carbon, ends_at: ?Carbon, all_day: bool, link: ?string, known_at: ?Carbon}
 */
class ScheduleService
{
    /** Items overlapping the half-open range [from, to): a point item (no end) counts when from <= start < to. */
    public function itemsBetween(User $user, Carbon $from, Carbon $to): array
    {
        return $this->gather($user, fn (Builder $q, string $s, string $e) => $q->where($s, '<', $to)
            ->where(fn (Builder $w) => $w->where($e, '>', $from)
                ->orWhere(fn (Builder $p) => $p->whereNull($e)->where($s, '>=', $from))));
    }

    /**
     * Prefilter for the notification window: every item with a trigger that may lie in [since, now], i.e. a start in
     * [since, now + 30 min] or an end in [since, now]. The caller applies the exact per-trigger test.
     */
    public function itemsFiring(User $user, Carbon $since, Carbon $now): array
    {
        $startsBefore = $now->copy()->addMinutes(30);

        return $this->gather($user, fn (Builder $q, string $s, string $e) => $q
            ->where(fn (Builder $w) => $w->whereBetween($s, [$since, $startsBefore])->orWhereBetween($e, [$since, $now])));
    }

    /** Idempotent: a repeated or concurrent enroll leaves exactly one row. */
    public function enroll(User $user, Course $course): void
    {
        CourseEnrollment::query()->insertOrIgnore([
            'user_id' => $user->id, 'course_id' => $course->id, 'enrolled_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function leave(User $user, Course $course): void
    {
        CourseEnrollment::query()->where('user_id', $user->id)->where('course_id', $course->id)->delete();
    }

    /** @return array<string, mixed> the API item (`GET /me/schedule`) */
    public static function present(array $item): array
    {
        return [
            'id' => $item['id'],
            'kind' => $item['kind'],
            'ref_id' => $item['ref_id'],
            'title' => $item['title'],
            'description' => $item['description'],
            'starts_at' => $item['starts_at']->toIso8601String(),
            'ends_at' => $item['ends_at']?->toIso8601String(),
            'all_day' => $item['all_day'],
            'link' => $item['link'],
        ];
    }

    /**
     * @param  Closure(Builder, string, string): Builder  $scope  constrains a source by its start and end columns
     * @return list<array<string, mixed>> sorted by start, then id
     */
    private function gather(User $user, Closure $scope): array
    {
        $items = [];

        $scope(Event::query()->active(), 'starts_at', 'ends_at')->get()->each(function (Event $e) use (&$items) {
            $items[] = [
                'id' => 'event:'.$e->public_id, 'kind' => 'event', 'ref_id' => $e->public_id, 'title' => $e->title,
                'description' => $e->description, 'starts_at' => $e->starts_at, 'ends_at' => $e->ends_at,
                'all_day' => $e->all_day, 'link' => null, 'known_at' => $e->updated_at ?? $e->created_at,
            ];
        });

        $scope(ExamSet::query()->visibleToStudents()->whereNotNull('scheduled_start_at'), 'scheduled_start_at', 'scheduled_end_at')
            ->get(['id', 'public_id', 'slug', 'title', 'status', 'current_version_id', 'scheduled_start_at', 'scheduled_end_at', 'updated_at'])
            ->each(function (ExamSet $s) use (&$items) {
                $items[] = [
                    'id' => 'exam:'.$s->public_id, 'kind' => 'exam', 'ref_id' => $s->slug, 'title' => $s->title,
                    'description' => null, 'starts_at' => $s->scheduled_start_at, 'ends_at' => $s->scheduled_end_at,
                    'all_day' => false, 'link' => '/dashboard/exams/'.$s->slug, 'known_at' => $s->updated_at,
                ];
            });

        // Through the Course relation so soft-deleted and non-published courses drop out; enrollment is owner-scoped.
        $enrolledAt = CourseEnrollment::query()->select('enrolled_at')
            ->whereColumn('course_id', 'course_sessions.course_id')->where('user_id', $user->id)->limit(1);
        $scope(
            CourseSession::query()->select('course_sessions.*')->selectSub($enrolledAt, 'enrolled_at')->whereHas('course', fn (Builder $c) => $c->published()
                ->whereHas('enrollments', fn (Builder $en) => $en->where('user_id', $user->id))),
            'starts_at', 'ends_at',
        )->with('course:id,public_id,title,description')->get()->each(function (CourseSession $s) use (&$items) {
            /** @var Course $course */
            $course = $s->course;
            $items[] = [
                'id' => 'session:'.$s->id, 'kind' => 'course', 'ref_id' => $course->public_id,
                'title' => $course->title.' · '.$s->title, 'description' => $course->description,
                'starts_at' => $s->starts_at, 'ends_at' => $s->ends_at, 'all_day' => false, 'link' => null,
                // Known to this user once the session exists AND they are enrolled.
                'known_at' => collect([$s->updated_at, $s->created_at, $s->enrolled_at ? Carbon::parse($s->enrolled_at) : null])->filter()->max(),
            ];
        });

        usort($items, fn (array $a, array $b) => [$a['starts_at']->getTimestamp(), $a['id']] <=> [$b['starts_at']->getTimestamp(), $b['id']]);

        return $items;
    }
}
