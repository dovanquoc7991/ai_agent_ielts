<?php

namespace App\Services\Spelling\Generators;

use App\Services\Games\SeededRandom;

/** Phone numbers whose random digits lean towards the learner's confused digits (adaptive practice, SPL-31). */
class BiasedPhoneGenerator extends PhoneGenerator
{
    /** @param list<string> $prefer digits to favour */
    public function __construct(private readonly array $prefer, private readonly int $pct = 60) {}

    protected function digit(SeededRandom $rng): string
    {
        $digit = parent::digit($rng);
        $roll = $rng->int(100);
        $pick = $rng->int(max(1, count($this->prefer)));

        return $this->prefer !== [] && $roll < $this->pct ? $this->prefer[$pick] : $digit;
    }
}
