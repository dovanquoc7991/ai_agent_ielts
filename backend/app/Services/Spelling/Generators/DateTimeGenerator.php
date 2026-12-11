<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;
use App\Services\Spelling\SpokenForms;

/**
 * SPL-05: a date ("the fifteenth of March", US "March fifteenth") or a clock time ("quarter past three", "seven thirty p m").
 * No pool is needed. Level 1 dates use days 1..12; level 2 adds every day and plain times; level 3 adds years and
 * "quarter past / ten to"; level 4 adds am/pm; level 5 speaks "in the evening" and may self-correct. The accepted
 * spellings are generated here (variants), so the checker needs no date logic.
 */
class DateTimeGenerator extends SpellGenerator
{
    private const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    private const GRID = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

    public function category(): SpellCategory
    {
        return SpellCategory::DATE_TIME;
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $filler = $this->filler($rng, $level);
        $time = $level >= 2 && $rng->int(2) === 0;
        $correct = $level >= 5 && $rng->int(100) < (int) config('vocabulary.lab.correction_pct', 30);

        return $time ? $this->time($rng, $level, $accent, $filler, $correct) : $this->date($rng, $level, $accent, $filler, $correct);
    }

    private function date(SeededRandom $rng, int $level, string $accent, array $filler, bool $correct): array
    {
        $month = 1 + $rng->int(12);
        $day = 1 + $rng->int($level === 1 ? 12 : self::DAYS[$month - 1]);
        $year = $level >= 3 ? 1990 + $rng->int(46) : null;
        $token = fn (int $d) => ['t' => 'date', 'day' => $d, 'month' => $month, 'year' => $year];
        $tokens = [...$filler, ...$this->say('carrier.date', $level >= 3), $token($day)];
        $distractors = [];
        if ($correct) {
            $wrong = match (true) {
                $day === 13 && self::DAYS[$month - 1] >= 30 => 30,
                $day === 30 => 13,
                default => $day % self::DAYS[$month - 1] + 1,
            };
            $distractors[] = $this->dateText($wrong, $month, $year);
            $tokens = [...$filler, ...$this->say('carrier.date'), $token($wrong), $this->pause(300), ...$this->say('correction.sorry'), $token($day)];
        }
        $name = SpokenForms::monthName($month);
        $suffix = $year !== null ? ' '.$year : '';
        $variants = [];
        foreach (["{$day}th {$name}", "{$day} of {$name}", "{$day}th of {$name}", "{$name} {$day}", "{$name} {$day}th"] as $v) {
            $variants[] = $v.$suffix;
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($this->dateText($day, $month, $year), 'date', 'Date', 'text', ['space', 'comma'], ['variants' => $variants, 'distractors' => $distractors]),
        ];
    }

    private function dateText(int $day, int $month, ?int $year): string
    {
        return $day.' '.SpokenForms::monthName($month).($year !== null ? ' '.$year : '');
    }

    private function time(SeededRandom $rng, int $level, string $accent, array $filler, bool $correct): array
    {
        $h = 1 + $rng->int(11);
        $m = match (true) {
            $level === 2 => $this->pick($rng, [0, 15, 30, 45]),
            default => $this->pick($rng, self::GRID),
        };
        $mer = $level >= 4 ? $this->pick($rng, ['am', 'pm']) : null;
        $style = $level >= 3 ? 'past' : 'digits';
        $token = fn (int $hh, int $mm) => ['t' => 'time', 'h' => $hh, 'm' => $mm, 'mer' => $mer, 'style' => $style, 'period' => $level >= 5];
        $tokens = [...$filler, ...$this->say('carrier.time', $level >= 3), $token($h, $m)];
        $distractors = [];
        if ($correct) {
            $wrongM = $this->pick($rng, array_values(array_diff(self::GRID, [$m])));
            $distractors[] = $this->timeText($h, $wrongM, $mer);
            $tokens = [...$filler, ...$this->say('carrier.time'), $token($h, $wrongM), $this->pause(300), ...$this->say('correction.sorry'), $token($h, $m)];
        }
        $mm = sprintf('%02d', $m);
        $variants = ["{$h}.{$mm}".($mer ? " {$mer}" : ''), sprintf('%02d:%s', $h, $mm).($mer ? " {$mer}" : '')];
        if ($mer !== null) {
            $h24 = $h % 12 + ($mer === 'pm' ? 12 : 0);
            array_push($variants, sprintf('%02d:%s', $h24, $mm), sprintf('%02d%s', $h24, $mm));
            $m === 0 && $variants[] = "{$h} {$mer}";
        } else {
            $variants[] = "{$h}{$mm}";
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($this->timeText($h, $m, $mer), 'time', 'Time', 'text', ['space'], ['variants' => $variants, 'distractors' => $distractors, 'needs_meridiem' => $mer !== null]),
        ];
    }

    private function timeText(int $h, int $m, ?string $mer): string
    {
        return $h.':'.sprintf('%02d', $m).($mer ? ' '.$mer : '');
    }
}
