<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;
use App\Services\Spelling\SpokenForms;

/**
 * SPL-03: a phone number read in groups ("double seven", "oh" or "zero"). Formats come from PHONE_FORMAT pool entries
 * such as `07700 900###` (`#` = random digit). Only numbers in ranges reserved for fiction are produced; every number
 * is checked against RESERVED and a format that could leave them is refused (also when an admin saves it).
 */
class PhoneGenerator extends SpellGenerator
{
    /** Ofcom drama ranges (UK), ACMA fictional landlines and listed mobile numbers (AU), 555-01xx (US). Verify before launch (SPL-50). */
    public const RESERVED = [
        '/^07700900\d{3}$/', '/^02079460\d{3}$/', '/^01614960\d{3}$/', '/^01134960\d{3}$/', '/^01314960\d{3}$/', '/^02920180\d{3}$/', '/^01632960\d{3}$/',
        '/^0[2378]5550\d{4}$/', '/^0491570(006|156|157|158|159|313|737)$/',
        '/^\d{3}55501\d{2}$/',
    ];

    public function category(): SpellCategory
    {
        return SpellCategory::PHONE;
    }

    public static function isReserved(string $digits): bool
    {
        foreach (self::RESERVED as $re) {
            if (preg_match($re, $digits)) {
                return true;
            }
        }

        return false;
    }

    /** True when the lowest and highest number of a format are both reserved (the ranges are contiguous). */
    public static function formatIsReserved(string $format): bool
    {
        foreach (['0', '9'] as $fill) {
            if (! self::isReserved(preg_replace('/\D/', '', str_replace('#', $fill, $format)) ?? '')) {
                return false;
            }
        }

        return true;
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $formats = $this->entries($pools, SpellCategory::PHONE_FORMAT, $accent, $level);
        $filler = $this->filler($rng, $level);
        if ($formats === []) {
            throw $this->notAvailable('phone number format');
        }
        $format = $this->pick($rng, $formats)['value'];
        $groups = [];
        $free = []; // per digit: was it random (a safe digit to change in a self-correction)
        $digits = '';
        foreach (preg_split('/\s+/', trim($format)) ?: [] as $g) {
            $groups[] = strlen($g);
            foreach (str_split($g) as $ch) {
                $digits .= $ch === '#' ? $this->digit($rng) : $ch;
                $free[] = $ch === '#';
            }
        }
        if (! self::isReserved($digits)) {
            throw new \LogicException('Phone format outside the reserved ranges.');
        }

        $zero = SpokenForms::defaultZero($accent);
        if ($level >= 4 && $accent !== 'en-US' && $rng->int(2) === 0) {
            $zero = $zero === 'oh' ? 'zero' : 'oh';
        }
        $gap = $this->gap($level);
        $multiples = $level >= 2;
        $digitsToken = fn (string $value, array $g) => ['t' => 'digits', 'value' => $value, 'groups' => $g, 'zero' => $zero, 'multiples' => $multiples, 'gap' => $gap];
        $lead = [...$filler, ...$this->say('carrier.phone', $level >= 3)];

        $distractors = [];
        $tokens = [...$lead, $digitsToken($digits, $groups)];
        if ($level >= 5 && $rng->int(100) < (int) config('vocabulary.lab.correction_pct', 30)) {
            $start = 0;
            $candidates = [];
            foreach ($groups as $gi => $size) {
                if (in_array(true, array_slice($free, $start, $size), true)) {
                    $candidates[] = [$gi, $start, $size];
                }
                $start += $size;
            }
            if ($candidates !== []) {
                [$gi, $start, $size] = $this->pick($rng, $candidates);
                $positions = array_values(array_filter(range($start, $start + $size - 1), fn ($p) => $free[$p]));
                $at = $this->pick($rng, $positions);
                $wrongDigits = $digits;
                $wrongDigits[$at] = (string) (((int) $digits[$at] + 1 + $rng->int(9)) % 10);
                $distractors[] = $this->grouped($wrongDigits, $groups);
                $tokens = [...$lead];
                $offset = 0;
                foreach ($groups as $i => $size2) {
                    if ($i === $gi) {
                        $tokens[] = $digitsToken(substr($wrongDigits, $offset, $size2), [$size2]);
                        $tokens[] = $this->pause(250);
                        array_push($tokens, ...$this->say('correction.sorry'));
                    }
                    $tokens[] = $digitsToken(substr($digits, $offset, $size2), [$size2]);
                    $tokens[] = $this->pause(150);
                    $offset += $size2;
                }
            }
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($this->grouped($digits, $groups), 'phone', 'Phone number', 'digits', ['space', 'hyphen', 'brackets'], ['distractors' => $distractors]),
        ];
    }

    /** A random digit; the adaptive practice subclass biases it (it must consume the same stream). */
    protected function digit(SeededRandom $rng): string
    {
        return (string) $rng->int(10);
    }

    /** @param list<int> $groups */
    private function grouped(string $digits, array $groups): string
    {
        $out = [];
        $offset = 0;
        foreach ($groups as $size) {
            $out[] = substr($digits, $offset, $size);
            $offset += $size;
        }

        return implode(' ', $out);
    }
}
