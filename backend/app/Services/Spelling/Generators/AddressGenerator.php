<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;

/**
 * SPL-04: one address field per item, as on a form: house number, street, town or postcode. Streets and towns come from
 * pool entries; a postcode pattern is `A` (letter), `9` (digit) and separators, e.g. `AA9A 9AA` (UK), `9999` (AU),
 * `99999` (US). A level 5 house number may be self-corrected ("fifteen ... sorry, fifty").
 */
class AddressGenerator extends SpellGenerator
{
    private const FIELDS = [1 => ['house', 'street'], 2 => ['house', 'street', 'town'], 3 => ['house', 'street', 'town', 'postcode'],
        4 => ['house', 'street', 'town', 'postcode'], 5 => ['house', 'street', 'town', 'postcode']];

    private const SUFFIXES = ['Road', 'Street', 'Avenue', 'Lane', 'Close', 'Drive', 'Way', 'Crescent', 'Court', 'Place', 'Terrace', 'Boulevard'];

    public function category(): SpellCategory
    {
        return SpellCategory::ADDRESS;
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $filler = $this->filler($rng, $level);
        // A field whose pool is empty (disabled by an admin, or no entry for this accent) is skipped; a house number always works.
        $pool = ['street' => SpellCategory::STREET, 'town' => SpellCategory::TOWN, 'postcode' => SpellCategory::POSTCODE_PATTERN];
        $fields = array_values(array_filter(self::FIELDS[$level], fn ($f) => ! isset($pool[$f]) || $this->entries($pools, $pool[$f], $accent, $level) !== []));
        $field = $this->pick($rng, $fields);
        $gap = $this->gap($level);

        return match ($field) {
            'house' => $this->house($rng, $level, $accent, $filler, $gap),
            'street' => $this->named($rng, $level, $accent, $pools, SpellCategory::STREET, 'street', 'Street', $filler, $gap),
            'town' => $this->named($rng, $level, $accent, $pools, SpellCategory::TOWN, 'town', 'Town', $filler, $gap),
            default => $this->postcode($rng, $level, $accent, $pools, $filler, $gap),
        };
    }

    private function house(SeededRandom $rng, int $level, string $accent, array $filler, int $gap): array
    {
        $number = match (true) {
            $level === 1 => 1 + $rng->int(9),
            $level === 2 => 10 + $rng->int(90),
            default => $rng->int(2) === 0 ? $this->teenOrTy($rng) : 10 + $rng->int(190),
        };
        $asWords = $level >= 3; // "fifteen" instead of "one five"
        $token = fn (int $n) => $asWords ? ['t' => 'number', 'value' => $n, 'form' => 'cardinal']
            : ['t' => 'digits', 'value' => (string) $n, 'groups' => [], 'multiples' => false, 'gap' => $gap];
        $distractors = [];
        $tokens = [...$filler, ...$this->say('carrier.house', $level >= 3), $token($number)];
        if ($level >= 5 && $this->teenPair($number) !== null && $rng->int(100) < (int) config('vocabulary.lab.correction_pct', 30)) {
            // The speaker first says the other member of the teen/ty pair, then corrects it: the key is the corrected number.
            $wrong = $this->teenPair($number);
            $distractors[] = (string) $wrong;
            $tokens = [...$filler, ...$this->say('carrier.house'), $token($wrong), $this->pause(300), ...$this->say('correction.sorry'), $token($number)];
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key((string) $number, 'house', 'House number', 'digits', ['space'], ['distractors' => $distractors]),
        ];
    }

    /** 13..19 or 30..90 (the pairs learners mix up by ear). */
    private function teenOrTy(SeededRandom $rng): int
    {
        $d = 3 + $rng->int(7); // 3..9

        return $rng->int(2) === 0 ? 10 + $d : $d * 10;
    }

    /** fifteen <-> fifty; null when the number is not part of a pair. */
    private function teenPair(int $n): ?int
    {
        if ($n >= 13 && $n <= 19) {
            return ($n - 10) * 10;
        }

        return $n >= 30 && $n <= 90 && $n % 10 === 0 ? 10 + $n / 10 : null;
    }

    private function named(SeededRandom $rng, int $level, string $accent, array $pools, SpellCategory $cat, string $field, string $label, array $filler, int $gap): array
    {
        $entries = $this->entries($pools, $cat, $accent, $level);
        if ($entries === []) {
            throw $this->notAvailable($field);
        }
        $e = $this->pick($rng, $entries);
        $parts = explode(' ', $e['value']);
        $suffix = count($parts) > 1 && in_array(end($parts), self::SUFFIXES, true) ? array_pop($parts) : null;
        $name = implode(' ', $parts);
        $tokens = [...$filler, ...$this->say('carrier.'.$field, $level >= 3)];
        if ($level <= 2) {
            $tokens[] = ['t' => 'word', 'value' => $name] + ($e['spoken_hint'] ? ['spoken' => $e['spoken_hint']] : []);
            $tokens[] = $this->pause(400);
        }
        $tokens[] = ['t' => 'spell', 'value' => $name, 'group' => 0, 'double' => $level >= 2, 'gap' => $gap];
        if ($suffix !== null) {
            $tokens[] = $this->pause(300);
            $tokens[] = ['t' => 'word', 'value' => $suffix];
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($e['value'], $field, $label, 'text', ['space']),
        ];
    }

    private function postcode(SeededRandom $rng, int $level, string $accent, array $pools, array $filler, int $gap): array
    {
        $patterns = $this->entries($pools, SpellCategory::POSTCODE_PATTERN, $accent, $level);
        if ($patterns === []) {
            throw $this->notAvailable('postcode');
        }
        $pattern = $this->pick($rng, $patterns)['value'];
        $value = '';
        $first = true;
        foreach (str_split($pattern) as $ch) {
            $value .= match ($ch) {
                'A' => $this->letter($rng, $level),
                '9' => (string) ($first ? 1 + $rng->int(9) : $rng->int(10)),
                default => $ch,
            };
            $first = $ch === ' ' || $ch === '-' ? true : false;
        }

        $tokens = [...$filler, ...$this->say($accent === 'en-US' ? 'carrier.zip' : 'carrier.postcode', $level >= 3)];
        foreach (preg_split('/[ -]/', $value) ?: [] as $gi => $group) {
            if ($gi > 0) {
                $tokens[] = $this->pause((int) round($gap * (float) config('vocabulary.lab.group_gap_factor', 2.5)));
            }
            // Runs of letters are spelled, runs of digits are read as digits.
            preg_match_all('/[A-Z]+|\d+/', $group, $runs);
            foreach ($runs[0] as $run) {
                $tokens[] = ctype_digit($run)
                    ? ['t' => 'digits', 'value' => $run, 'groups' => [], 'multiples' => false, 'gap' => $gap]
                    : ['t' => 'spell', 'value' => $run, 'group' => $gi, 'double' => false, 'gap' => $gap];
            }
        }
        $digitsOnly = ! str_contains($pattern, 'A');

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($value, 'postcode', $accent === 'en-US' ? 'Zip code' : 'Postcode', $digitsOnly ? 'digits' : 'alphanumeric', ['space', 'hyphen']),
        ];
    }
}
