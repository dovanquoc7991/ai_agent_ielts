<?php

namespace App\Services\Exams;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class StudyTimeService
{
    public function heartbeat(User $user, bool $active): void
    {
        DB::transaction(function () use ($user, $active) {
            $lockedUser = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $now = CarbonImmutable::now('UTC');
            $lastSeen = $lockedUser->study_time_last_seen_at;

            if ($lastSeen !== null) {
                $elapsed = $now->getTimestamp() - $lastSeen->getTimestamp();
                if ($elapsed > 0 && $elapsed <= (int) config('exam.attempt.heartbeat_gap_seconds', 90)) {
                    $this->recordSeconds($lockedUser->id, CarbonImmutable::instance($lastSeen), $now);
                }
            }

            $lockedUser->forceFill(['study_time_last_seen_at' => $active ? $now : null])->save();
        });
    }

    private function recordSeconds(int $userId, CarbonImmutable $from, CarbonImmutable $to): void
    {
        $timezone = (string) config('exam.quota_timezone', 'Asia/Ho_Chi_Minh');
        $cursor = $from->setTimezone($timezone);
        $end = $to->setTimezone($timezone);

        while ($cursor->lt($end)) {
            $nextDay = $cursor->startOfDay()->addDay();
            $segmentEnd = $end->lt($nextDay) ? $end : $nextDay;
            $seconds = $segmentEnd->getTimestamp() - $cursor->getTimestamp();

            if ($seconds > 0) {
                $day = $cursor->toDateString();
                DB::table('daily_activity')->insertOrIgnore([
                    'user_id' => $userId,
                    'day_key' => $day,
                    'study_seconds' => 0,
                ]);
                DB::table('daily_activity')->where('user_id', $userId)->where('day_key', $day)
                    ->increment('study_seconds', $seconds);
            }

            $cursor = $segmentEnd;
        }
    }
}
