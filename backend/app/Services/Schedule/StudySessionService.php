<?php

namespace App\Services\Schedule;

use App\Exceptions\ApiProblemException;
use App\Models\CourseSession;
use App\Models\StudySession;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A learner's personal study sessions (ADR-019, DRAFT). Always scoped to the owner. They notify their owner only
 * (see ScheduleService::itemsFiring) and may not overlap another own session or a session of an enrolled course.
 */
class StudySessionService
{
    public const MAX_PER_USER = 1000;

    /** @return Collection<int, StudySession> sessions overlapping [from, to), ordered by start */
    public function between(User $user, Carbon $from, Carbon $to): Collection
    {
        return $user->studySessions()
            ->where('starts_at', '<', $to)->where('ends_at', '>', $from)
            ->orderBy('starts_at')->orderBy('id')->get();
    }

    /** @param array<string, mixed> $data validated, date-times already UTC */
    public function create(User $user, array $data): StudySession
    {
        return DB::transaction(function () use ($user, $data) {
            $this->lockOwner($user->id);
            if ($user->studySessions()->count() >= self::MAX_PER_USER) {
                throw ValidationException::withMessages(['title' => 'You can keep at most '.self::MAX_PER_USER.' study sessions.']);
            }
            $session = $user->studySessions()->make($data);
            $this->assertFree($user, $session);
            $session->forceFill(['schedule_changed_at' => now()])->save();

            return $session->refresh();
        });
    }

    /**
     * Overlap is only checked when a time changes, so an already overlapping session can still be renamed.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(StudySession $session, array $data): StudySession
    {
        return DB::transaction(function () use ($session, $data) {
            $user = $this->lockOwner($session->user_id);
            // Re-read under the lock: a concurrent PATCH may have moved the session since it was loaded.
            $session = $user->studySessions()->whereKey($session->id)->firstOrFail();
            $session->fill($data);
            if ($session->isDirty(['starts_at', 'ends_at'])) {
                // The request checked a partial PATCH against the values stored before the lock.
                if (! $session->ends_at->gt($session->starts_at)) {
                    throw ValidationException::withMessages(['ends_at' => 'The end must be after the start.']);
                }
                $this->assertFree($user, $session);
                $session->forceFill(['schedule_changed_at' => now()]);
            }
            $session->save();

            return $session;
        });
    }

    public function find(User $user, string $publicId): StudySession
    {
        return $user->studySessions()->where('public_id', $publicId)->firstOrFail();
    }

    /** Locks the owner row so concurrent writes cannot both pass the cap or the overlap check. */
    private function lockOwner(int $userId): User
    {
        return User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
    }

    /**
     * Half-open overlap (touching times are fine) with another own session or a session of an enrolled, published
     * course. Exams and events never block.
     *
     * @throws ApiProblemException 422 schedule_conflict, naming the earliest-starting conflict
     */
    private function assertFree(User $user, StudySession $session): void
    {
        $own = $user->studySessions()
            ->where('starts_at', '<', $session->ends_at)->where('ends_at', '>', $session->starts_at)
            ->when($session->exists, fn ($q) => $q->whereKeyNot($session->id))
            ->orderBy('starts_at')->orderBy('id')->first();
        $course = CourseSession::query()->visibleTo($user)
            ->where('starts_at', '<', $session->ends_at)->where('ends_at', '>', $session->starts_at)
            ->with('course:id,title')->orderBy('starts_at')->orderBy('id')->first();

        if ($own === null && $course === null) {
            return;
        }
        [$kind, $hit, $title] = $course === null || ($own !== null && $own->starts_at->lte($course->starts_at))
            ? ['study', $own, $own->title]
            : ['course', $course, $course->course->title.' · '.$course->title];

        throw new ApiProblemException(422, 'This time overlaps another session in your schedule.', 'schedule_conflict', [
            'conflict' => [
                'kind' => $kind,
                'title' => $title,
                'starts_at' => $hit->starts_at->toIso8601String(),
                'ends_at' => $hit->ends_at->toIso8601String(),
            ],
        ]);
    }

    public static function present(StudySession $s): array
    {
        return [
            'id' => $s->public_id,
            'title' => $s->title,
            'starts_at' => $s->starts_at->toIso8601String(),
            'ends_at' => $s->ends_at->toIso8601String(),
            'notes' => $s->notes,
        ];
    }
}
