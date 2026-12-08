<?php

namespace Tests\Unit;

use App\Services\Gamification\StreakCalculator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** GAM-21/22: the one streak. Pure, dates are local Y-m-d; freeze_every 7, freeze_max 2. */
class StreakCalculatorTest extends TestCase
{
    private static function days(string $from, int $n): array
    {
        return array_map(fn ($i) => date('Y-m-d', strtotime("$from +$i days")), range(0, $n - 1));
    }

    public static function cases(): array
    {
        return [
            'empty' => [[], '2026-12-08', 0, 0, 0],
            'today only' => [['2026-12-08'], '2026-12-08', 1, 1, 0],
            'yesterday keeps it alive' => [['2026-12-07'], '2026-12-08', 1, 1, 0],
            'two days ago without a freeze resets' => [['2026-12-06'], '2026-12-08', 0, 1, 0],
            'duplicates count once (exam and vocabulary on one day)' => [['2026-12-08', '2026-12-08', '2026-12-07'], '2026-12-08', 2, 2, 0],
            'unordered input' => [['2026-12-08', '2026-12-06', '2026-12-07'], '2026-12-08', 3, 3, 0],
            'seven days earn a freeze' => [self::days('2026-12-02', 7), '2026-12-08', 7, 7, 1],
            'six days earn nothing' => [self::days('2026-12-03', 6), '2026-12-08', 6, 6, 0],
            'a single missed day today consumes the freeze' => [self::days('2026-11-30', 7), '2026-12-08', 7, 7, 0],
            'a longer gap resets, freeze is kept, longest is retained' => [self::days('2026-11-29', 7), '2026-12-08', 0, 7, 1],
            'freeze bridges a past gap, the bridged day does not count' => [
                [...self::days('2026-11-24', 7), '2026-12-02', '2026-12-03'], '2026-12-03', 9, 9, 0,
            ],
            'one missed day without a freeze restarts the run' => [['2026-12-01', '2026-12-02', '2026-12-04'], '2026-12-04', 1, 2, 0],
            'two missed days restart even with a freeze' => [[...self::days('2026-11-24', 7), '2026-12-03'], '2026-12-03', 1, 7, 1],
            'at most two freezes are held' => [self::days('2026-11-18', 21), '2026-12-08', 21, 21, 2],
            'two freezes, one consumed by a later gap' => [
                [...self::days('2026-11-01', 14), '2026-11-16'], '2026-11-16', 15, 15, 1,
            ],
        ];
    }

    #[DataProvider('cases')]
    public function test_streak(array $dates, string $today, int $current, int $longest, int $freezes): void
    {
        $this->assertSame(['current' => $current, 'longest' => $longest, 'freezes_available' => $freezes], StreakCalculator::compute($dates, $today, 7, 2));
    }
}
