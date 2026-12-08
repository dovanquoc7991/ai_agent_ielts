<?php

namespace App\Services\Games;

/** Tiny deterministic generator (xorshift32): the same seed always yields the same rounds. Not for security. */
final class SeededRandom
{
    private const MASK = 0xFFFFFFFF;

    private int $state;

    public function __construct(int $seed)
    {
        $this->state = ($seed & self::MASK) ?: 1;
    }

    /** 0 .. 2^32 - 1 */
    public function next(): int
    {
        $x = $this->state;
        $x ^= ($x << 13) & self::MASK;
        $x ^= $x >> 17;
        $x ^= ($x << 5) & self::MASK;

        return $this->state = $x;
    }

    /** 0 .. $max - 1 */
    public function int(int $max): int
    {
        return $max <= 1 ? 0 : $this->next() % $max;
    }

    /**
     * @template T
     *
     * @param  array<int, T>  $items
     * @return array<int, T> reindexed copy
     */
    public function shuffle(array $items): array
    {
        $items = array_values($items);
        for ($i = count($items) - 1; $i > 0; $i--) {
            $j = $this->int($i + 1);
            [$items[$i], $items[$j]] = [$items[$j], $items[$i]];
        }

        return $items;
    }
}
