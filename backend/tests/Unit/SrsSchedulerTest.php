<?php

namespace Tests\Unit;

use App\Enums\VocabRating;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SrsSchedulerTest extends TestCase
{
    private const DAY = '2026-12-08';

    private function card(array $over = []): array
    {
        return $over + ['box' => 0, 'reps' => 0, 'lapses' => 0, 'consecutive_correct' => 0, 'last_failed_on' => null, 'leech' => false];
    }

    private function day(string $d = self::DAY): CarbonImmutable
    {
        return CarbonImmutable::parse($d, 'Asia/Ho_Chi_Minh')->startOfDay();
    }

    public static function boxTable(): array
    {
        $rows = [];
        // [rating][box 0..5] => new box
        $expect = [
            'AGAIN' => [1, 1, 1, 1, 1, 1],
            'HARD' => [1, 1, 2, 3, 4, 5],
            'GOOD' => [1, 2, 3, 4, 5, 5],
            'EASY' => [2, 3, 4, 5, 5, 5],
        ];
        $interval = [1 => 1, 2 => 2, 3 => 4, 4 => 8, 5 => 16];
        foreach ($expect as $rating => $boxes) {
            foreach ($boxes as $box => $new) {
                $rows["$rating from box $box"] = [$rating, $box, $new, $interval[$new]];
            }
        }

        return $rows;
    }

    #[DataProvider('boxTable')]
    public function test_box_and_interval(string $rating, int $box, int $newBox, int $days): void
    {
        $out = (new SrsScheduler)->review($this->card(['box' => $box]), VocabRating::from($rating), $this->day());

        $this->assertSame($newBox, $out['box']);
        $this->assertSame($days, $out['interval']);
        $this->assertSame($this->day()->addDays($days)->toDateString(), $out['due_on']);
        $this->assertSame(1, $out['reps']);
    }

    public function test_again_counts_one_lapse_per_day(): void
    {
        $s = new SrsScheduler;
        $a = $s->review($this->card(['box' => 3]), VocabRating::AGAIN, $this->day());
        $this->assertSame(1, $a['lapses']);
        $this->assertSame(self::DAY, $a['last_failed_on']);

        $b = $s->review($a, VocabRating::AGAIN, $this->day());
        $this->assertSame(1, $b['lapses'], 'second failure on the same day is not another lapse');

        $c = $s->review($b, VocabRating::AGAIN, $this->day('2026-12-09'));
        $this->assertSame(2, $c['lapses']);
    }

    public function test_good_and_easy_count_and_hard_again_reset_consecutive_correct(): void
    {
        $s = new SrsScheduler;
        $c = $s->review($this->card(), VocabRating::GOOD, $this->day());
        $c = $s->review($c, VocabRating::EASY, $this->day());
        $this->assertSame(2, $c['consecutive_correct']);
        $this->assertSame(0, $s->review($c, VocabRating::HARD, $this->day())['consecutive_correct']);
        $this->assertSame(0, $s->review($c, VocabRating::AGAIN, $this->day())['consecutive_correct']);
    }

    public function test_leech_is_set_at_threshold_and_cleared_after_three_correct(): void
    {
        $s = new SrsScheduler;
        $c = $this->card(['box' => 2, 'lapses' => 4]);
        $c = $s->review($c, VocabRating::AGAIN, $this->day());
        $this->assertSame(5, $c['lapses']);
        $this->assertTrue($c['leech']);

        $c = $s->review($c, VocabRating::GOOD, $this->day('2026-12-09'));
        $c = $s->review($c, VocabRating::EASY, $this->day('2026-12-10'));
        $this->assertTrue($c['leech'], 'still flagged after two');
        $this->assertTrue($s->review($c, VocabRating::HARD, $this->day('2026-12-11'))['leech'], 'HARD does not clear');
        $c = $s->review($c, VocabRating::GOOD, $this->day('2026-12-11'));
        $this->assertFalse($c['leech']);
        $this->assertSame(5, $c['lapses']);
        // A later GOOD never re-flags; only a new lapse does.
        $this->assertFalse($s->review($c, VocabRating::GOOD, $this->day('2026-12-12'))['leech']);
    }

    public function test_below_threshold_is_not_leech(): void
    {
        $c = (new SrsScheduler)->review($this->card(['lapses' => 3]), VocabRating::AGAIN, $this->day());
        $this->assertFalse($c['leech']);
    }

    public static function states(): array
    {
        return [
            'box 1' => [1, 0, 'LEARNING'], 'box 2' => [2, 0, 'LEARNING'], 'box 3' => [3, 9, 'REVIEWING'], 'box 4' => [4, 9, 'REVIEWING'],
            'box 5 one correct' => [5, 1, 'REVIEWING'], 'box 5 two correct' => [5, 2, 'MASTERED'], 'box 0' => [0, 0, 'NEW'],
        ];
    }

    #[DataProvider('states')]
    public function test_state_mapping(int $box, int $correct, string $state): void
    {
        $this->assertSame($state, (new SrsScheduler)->state($box, $correct)->value);
    }

    public function test_reaching_mastered_through_reviews(): void
    {
        $s = new SrsScheduler;
        $c = $this->card(['box' => 4, 'consecutive_correct' => 1]);
        $c = $s->review($c, VocabRating::GOOD, $this->day());
        $this->assertSame('MASTERED', $c['state']);
        $this->assertSame('REVIEWING', $s->review($c, VocabRating::HARD, $this->day())['state']);
    }

    public function test_intervals_come_from_config(): void
    {
        config()->set('vocabulary.srs.intervals', [1, 3, 7, 14, 30]);
        $out = (new SrsScheduler)->review($this->card(['box' => 1]), VocabRating::GOOD, $this->day());
        $this->assertSame(3, $out['interval']);
        $this->assertSame('2026-12-11', $out['due_on']);
    }

    public function test_day_boundary_in_vietnam_time(): void
    {
        $tz = SrsScheduler::timezone();
        $this->assertSame('Asia/Ho_Chi_Minh', $tz);
        // 23:59 on the 8th (Vietnam) is the 8th; 00:01 on the 9th is the 9th, although both are the same UTC date or not.
        $late = CarbonImmutable::parse('2026-12-08 23:59', $tz);
        $early = CarbonImmutable::parse('2026-12-09 00:01', $tz);
        $s = new SrsScheduler;
        $a = $s->review($this->card(), VocabRating::GOOD, $late->setTimezone($tz)->startOfDay());
        $b = $s->review($this->card(), VocabRating::GOOD, $early->setTimezone($tz)->startOfDay());
        $this->assertSame('2026-12-09', $a['due_on']);
        $this->assertSame('2026-12-10', $b['due_on']);
        // The same instant seen from UTC would still be the 8th at 00:01 Vietnam (17:01 UTC on the 8th).
        $this->assertSame('2026-12-08', $early->utc()->toDateString());
        $this->assertSame('2026-12-09', $early->setTimezone($tz)->toDateString());
    }

    public function test_property_box_stays_in_range_and_lapses_never_decrease(): void
    {
        $s = new SrsScheduler;
        mt_srand(42);
        $ratings = VocabRating::cases();
        $c = $this->card();
        for ($i = 0; $i < 500; $i++) {
            $prev = $c;
            $c = $s->review($c, $ratings[mt_rand(0, 3)], $this->day()->addDays(intdiv($i, 3)));
            $this->assertGreaterThanOrEqual(1, $c['box']);
            $this->assertLessThanOrEqual(5, $c['box']);
            $this->assertGreaterThanOrEqual($prev['lapses'], $c['lapses']);
            $this->assertSame($prev['reps'] + 1, $c['reps']);
        }
    }
}
