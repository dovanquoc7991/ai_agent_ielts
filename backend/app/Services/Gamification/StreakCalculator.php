<?php

namespace App\Services\Gamification;

/**
 * The one streak of the platform (GAM-21/22, VOCABULARY_ARCHITECTURE 8.2). Pure: local dates in, numbers out.
 *
 * Scan the active dates in order. A run grows by one per active day; a single missed day is bridged by a held freeze
 * (the bridged day does not add to the run), any other gap restarts the run at 1 (held freezes are kept). One freeze is
 * earned each time the run reaches a multiple of `freeze_every`, at most `freeze_max` held. Nothing is stored, so
 * nothing can drift or be double counted.
 */
class StreakCalculator
{
    /**
     * @param  array<int, string>  $activeDates  local Y-m-d dates, any order, duplicates allowed
     * @param  string  $today  local Y-m-d
     * @return array{current: int, longest: int, freezes_available: int}
     */
    public static function compute(array $activeDates, string $today, ?int $every = null, ?int $max = null): array
    {
        $every ??= max(1, (int) config('vocabulary.streak.freeze_every', 7));
        $max ??= max(0, (int) config('vocabulary.streak.freeze_max', 2));

        $dates = array_values(array_unique($activeDates));
        sort($dates);

        $run = 0;
        $longest = 0;
        $freezes = 0;
        $prev = null;
        foreach ($dates as $date) {
            $gap = $prev === null ? 0 : self::days($prev, $date) - 1; // missed days in between
            if ($prev === null || $gap > 1 || ($gap === 1 && $freezes === 0)) {
                $run = 1;
            } else {
                if ($gap === 1) {
                    $freezes--;
                }
                $run++;
            }
            if ($run % $every === 0) {
                $freezes = min($max, $freezes + 1);
            }
            $longest = max($longest, $run);
            $prev = $date;
        }

        if ($prev === null || $prev > $today) {
            return ['current' => $prev === null ? 0 : $run, 'longest' => $longest, 'freezes_available' => $freezes];
        }

        // Days missed between the last active day and today (today itself is still open).
        $missed = self::days($prev, $today) - 1;
        if ($missed <= 0) {
            return ['current' => $run, 'longest' => $longest, 'freezes_available' => $freezes];
        }
        if ($missed === 1 && $freezes > 0) { // the freeze is consumed automatically
            return ['current' => $run, 'longest' => $longest, 'freezes_available' => $freezes - 1];
        }

        return ['current' => 0, 'longest' => $longest, 'freezes_available' => $freezes];
    }

    private static function days(string $from, string $to): int
    {
        return (int) round((strtotime($to.' 00:00:00 UTC') - strtotime($from.' 00:00:00 UTC')) / 86400);
    }
}
