<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Exceptions\ApiProblemException;
use App\Services\Games\SeededRandom;
use App\Services\Spelling\SpokenForms;

/**
 * Pure, seeded item generator of the Spelling and Numbers Lab (architecture 4.1): the same (level, accent, seed, count,
 * pools) always yields the same items. An item is a typed script (architecture 3.4) plus a server-only answer key built
 * from the same structure, so the key can never disagree with what is spoken.
 *
 * @phpstan-type Pool array<string, list<array{value: string, difficulty: int, locale_tags: list<string>, spoken_hint: ?string}>>
 */
abstract class SpellGenerator
{
    /** Bump when pool selection or the ladder changes in a way that alters items for an old seed (stored on the session). */
    public const VERSION = 1;

    public const LEVELS = [1, 2, 3, 4, 5];

    /** Letter groups that are easy to confuse by ear (SPL-13). */
    public const CONFUSABLE = [['A', 'E', 'I'], ['B', 'D', 'P', 'T', 'V'], ['F', 'S'], ['M', 'N'], ['G', 'J'], ['C', 'S', 'Z']];

    abstract public function category(): SpellCategory;

    /** @return array{script: array<string, mixed>, answer_key: array<string, mixed>} */
    abstract protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array;

    /**
     * @param  Pool  $pools
     * @return list<array{script: array<string, mixed>, answer_key: array<string, mixed>}>
     *
     * @throws ApiProblemException 422 not_available when the pools cannot supply this category
     */
    public function generate(int $level, string $accent, int $seed, int $count, array $pools): array
    {
        $rng = new SeededRandom($seed);
        $accent = SpokenForms::accent($accent);
        $level = max(1, min(5, $level));
        $items = [];
        $seen = [];
        for ($attempt = 0; count($items) < $count && $attempt < $count * 25; $attempt++) {
            $item = $this->item($rng, $level, $accent, $pools);
            if (isset($seen[$item['answer_key']['canonical']])) {
                continue;
            }
            $seen[$item['answer_key']['canonical']] = true;
            $items[] = $item;
        }
        while (count($items) < $count) { // a tiny pool: allow repeats rather than a short session
            $items[] = $this->item($rng, $level, $accent, $pools);
        }

        return $items;
    }

    protected function gap(int $level): int
    {
        return (int) config("vocabulary.lab.letter_gap_ms.$level", 500);
    }

    /** @return array{v: int, locale: string, tokens: list<array<string, mixed>>} */
    protected function script(string $accent, array $tokens): array
    {
        return ['v' => 1, 'locale' => $accent, 'tokens' => array_values($tokens)];
    }

    /** @return array<string, mixed> */
    protected function key(string $canonical, string $field, string $label, string $hint, array $ignore, array $extra = []): array
    {
        return $extra + [
            'canonical' => $canonical, 'variants' => [], 'distractors' => [], 'category' => $this->category()->value, 'field' => $field,
            'label' => $label, 'input_hint' => $hint, 'ignore' => $ignore, 'digits_only' => $hint === 'digits', 'lenient_zero' => false,
            'strict_groups' => false, 'normaliser' => 'spell.v1',
        ];
    }

    /** @return list<array<string, mixed>> */
    protected function say(string $phrase, bool $on = true): array
    {
        return $on ? [['t' => 'say', 'phrase' => $phrase]] : [];
    }

    protected function pause(int $ms): array
    {
        return ['t' => 'pause', 'ms' => $ms];
    }

    /** Level 4+: a share of the items starts with a filler. @return list<array<string, mixed>> */
    protected function filler(SeededRandom $rng, int $level): array
    {
        $roll = $rng->int(100); // always consumed, so the item layout does not shift the stream
        if ($level >= 4 && $roll < (int) config('vocabulary.lab.filler_pct', 40)) {
            return [['t' => 'say', 'phrase' => 'filler.um'], $this->pause(300)];
        }

        return [];
    }

    protected function pick(SeededRandom $rng, array $list): mixed
    {
        return $list[$rng->int(count($list))];
    }

    protected function letter(SeededRandom $rng, int $level, bool $confusableOnly = false): string
    {
        $all = range('A', 'Z');
        if ($confusableOnly || ($level >= 3 && $rng->int(100) < 60)) {
            return $this->pick($rng, array_values(array_unique(array_merge(...self::CONFUSABLE))));
        }

        return $this->pick($rng, $all);
    }

    /**
     * Pool entries usable for this accent and level, in a stable order: difficulty up to the level, preferring the top two
     * difficulties when there are enough of them.
     *
     * @param  Pool  $pools
     * @return list<array{value: string, difficulty: int, locale_tags: list<string>, spoken_hint: ?string}>
     */
    protected function entries(array $pools, SpellCategory $category, string $accent, int $level, ?string $tag = null): array
    {
        $rows = array_values(array_filter($pools[$category->value] ?? [], function ($e) use ($accent, $tag) {
            $tags = $e['locale_tags'] ?? [];
            $accentOk = ! array_intersect($tags, SpokenForms::ACCENTS) || in_array($accent, $tags, true);

            return $accentOk && ($tag === null || in_array($tag, $tags, true));
        }));
        usort($rows, fn ($a, $b) => strcmp($a['value'], $b['value']));
        $upTo = array_values(array_filter($rows, fn ($e) => $e['difficulty'] <= $level));
        $near = array_values(array_filter($upTo, fn ($e) => $e['difficulty'] >= $level - 1));

        return count($near) >= 3 ? $near : ($upTo !== [] ? $upTo : $rows);
    }

    protected function notAvailable(string $what): ApiProblemException
    {
        return new ApiProblemException(422, "No {$what} is available for this accent and level yet.", 'not_available');
    }
}
