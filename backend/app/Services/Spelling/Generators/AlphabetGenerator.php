<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;

/** SPL-01: a short run of letters. Level 1 avoids confusable letters; level 3+ builds in confusable pairs/triples. */
class AlphabetGenerator extends SpellGenerator
{
    private const LENGTH = [1 => 3, 2 => 4, 3 => 4, 4 => 5, 5 => 6];

    public function category(): SpellCategory
    {
        return SpellCategory::ALPHABET;
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $length = self::LENGTH[$level];
        $filler = $this->filler($rng, $level);
        $letters = [];
        if ($level === 1) {
            $safe = array_values(array_diff(range('A', 'Z'), array_merge(...self::CONFUSABLE)));
            for ($i = 0; $i < $length; $i++) {
                $letters[] = $this->pick($rng, $safe);
            }
        } elseif ($level === 2) {
            for ($i = 0; $i < $length; $i++) {
                $letters[] = $this->pick($rng, range('A', 'Z'));
            }
        } else {
            $group = $this->pick($rng, self::CONFUSABLE);
            $take = $level >= 4 && count($group) >= 3 ? 3 : 2;
            $letters = array_slice($rng->shuffle($group), 0, $take);
            while (count($letters) < $length) {
                $letters[] = $this->letter($rng, $level);
            }
            $letters = $rng->shuffle($letters);
            if ($level >= 4 && $rng->int(2) === 0) { // a doubled letter ("double P")
                $at = $rng->int($length - 1);
                $letters[$at + 1] = $letters[$at];
            }
        }
        $value = implode('', $letters);

        return [
            'script' => $this->script($accent, [...$filler, ['t' => 'spell', 'value' => $value, 'group' => 0, 'double' => true, 'gap' => $this->gap($level)]]),
            'answer_key' => $this->key($value, 'letters', 'Letters', 'letters', ['space', 'hyphen', 'comma']),
        ];
    }
}
