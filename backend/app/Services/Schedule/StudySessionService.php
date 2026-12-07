<?php

namespace App\Services\Schedule;

use App\Models\StudySession;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** A learner's personal study sessions (ADR-019, DRAFT). Always scoped to the owner; no notifications. */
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
            // Lock the owner row so concurrent creates cannot overshoot the cap.
            User::query()->whereKey($user->id)->lockForUpdate()->first();
            if ($user->studySessions()->count() >= self::MAX_PER_USER) {
                throw ValidationException::withMessages(['title' => 'You can keep at most '.self::MAX_PER_USER.' study sessions.']);
            }

            return $user->studySessions()->create($data)->refresh();
        });
    }

    /** @param array<string, mixed> $data */
    public function update(StudySession $session, array $data): StudySession
    {
        $session->update($data);

        return $session;
    }

    public function find(User $user, string $publicId): StudySession
    {
        return $user->studySessions()->where('public_id', $publicId)->firstOrFail();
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
