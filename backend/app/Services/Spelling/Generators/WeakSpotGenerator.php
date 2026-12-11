<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Exceptions\ApiProblemException;
use App\Services\Games\SeededRandom;
use App\Services\Spelling\SpokenForms;

/**
 * Adaptive practice (SPL-31, architecture 4.4): a seeded mix in which `lab.weak_share_pct` (at least, rounded up) of the
 * items contain the characters of the learner's top confusion pairs and the rest are ordinary items of the four base
 * categories at the session level. Without pairs every item is ordinary. Each item keeps its own category in its answer
 * key (`category`); weak items carry `weak: true` (server side only). Pure: same (pairs, level, accent, seed, count, pools),
 * same items.
 */
class WeakSpotGenerator extends SpellGenerator
{
    private const LENGTH = [1 => 3, 2 => 4, 3 => 4, 4 => 5, 5 => 6];

    /** @param list<array{kind: string, expected: string, actual: ?string}> $pairs priority order */
    public function __construct(private readonly array $pairs = []) {}

    public function category(): SpellCategory
    {
        return SpellCategory::WEAK_SPOTS;
    }

    /** @return list<SpellGenerator> */
    private function bases(): array
    {
        return [new AlphabetGenerator, new NameGenerator, new PhoneGenerator, new AddressGenerator];
    }

    /** An ordinary item: the base categories in a seeded rotation; the first one that has content wins. */
    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $bases = $this->bases();
        $start = $rng->int(count($bases));
        $seed = 1 + $rng->int(2147483646);
        for ($i = 0; $i < count($bases); $i++) {
            try {
                return $bases[($start + $i) % count($bases)]->generate($level, $accent, $seed, 1, $pools)[0];
            } catch (ApiProblemException) {
                continue;
            }
        }
        throw $this->notAvailable('practice item');
    }

    public function generate(int $level, string $accent, int $seed, int $count, array $pools): array
    {
        $rng = new SeededRandom($seed);
        $accent = SpokenForms::accent($accent);
        $level = max(1, min(5, $level));
        $pairs = array_values($this->pairs);
        $weakN = $pairs === [] ? 0 : (int) ceil($count * (int) config('vocabulary.lab.weak_share_pct', 60) / 100);
        $weakSlots = array_flip(array_slice($rng->shuffle(range(0, max(0, $count - 1))), 0, $weakN));

        $items = [];
        $seen = [];
        $weakDone = 0;
        for ($i = 0; $i < $count; $i++) {
            $item = null;
            if (isset($weakSlots[$i])) {
                for ($try = 0; $try < 6 && $item === null; $try++) {
                    $c = $this->weak($rng, $level, $accent, $pools, $pairs[$weakDone % count($pairs)]);
                    $item = $c !== null && ! isset($seen[$c['answer_key']['canonical']]) ? $c : null;
                }
                $item !== null && $weakDone++;
            }
            for ($try = 0; $item === null; $try++) {
                $c = $this->item($rng, $level, $accent, $pools);
                if (! isset($seen[$c['answer_key']['canonical']]) || $try >= 6) { // a tiny pool: allow a repeat
                    $item = $c;
                }
            }
            $seen[$item['answer_key']['canonical']] = true;
            $items[] = $item;
        }

        return $items;
    }

    /** @return ?array{script: array<string, mixed>, answer_key: array<string, mixed>} null when no item with the pair's characters could be built */
    private function weak(SeededRandom $rng, int $level, string $accent, array $pools, array $pair): ?array
    {
        $e = (string) $pair['expected'];
        $a = (string) ($pair['actual'] ?? '');
        $seed = 1 + $rng->int(2147483646);
        $viaName = $rng->int(2) === 0;
        try {
            $item = match ($pair['kind']) {
                'LETTER' => $viaName ? $this->name($level, $accent, $pools, $seed, fn ($v) => stripos($v, $e) !== false)
                    : $this->alphabet($rng, $level, $accent, [$e, ...(ctype_alpha($a) ? [$a] : [])]),
                'DIGIT' => (new BiasedPhoneGenerator(array_values(array_filter([$e, ctype_digit($a) ? $a : null], fn ($d) => $d !== null))))
                    ->generate($level, $accent, $seed, 1, $pools)[0],
                'STRUCTURE' => $e === 'double' ? $this->name($level, $accent, $pools, $seed, fn ($v) => (bool) preg_match('/(.)\1/i', $v)) : null,
                default => null,
            };
        } catch (ApiProblemException) {
            return null;
        }
        if ($item === null) {
            return null;
        }
        $canonical = (string) $item['answer_key']['canonical'];
        $has = $pair['kind'] === 'STRUCTURE' ? (bool) preg_match('/(.)\1/i', $canonical) : stripos($canonical, $e) !== false;
        if (! $has) {
            return null;
        }
        $item['answer_key']['weak'] = true;

        return $item;
    }

    /** @param callable(string): bool $match */
    private function name(int $level, string $accent, array $pools, int $seed, callable $match): array
    {
        $names = $pools['NAME'] ?? [];
        $kept = [];
        foreach (['first', 'surname'] as $tag) {
            $tagged = array_values(array_filter($names, fn ($n) => in_array($tag, $n['locale_tags'] ?? [], true)));
            $hits = array_values(array_filter($tagged, fn ($n) => $match($n['value'])));
            array_push($kept, ...($hits !== [] ? $hits : $tagged));
        }
        $pools['NAME'] = $kept;

        return (new NameGenerator)->generate($level, $accent, $seed, 1, $pools)[0];
    }

    /** @param list<string> $must letters that have to appear */
    private function alphabet(SeededRandom $rng, int $level, string $accent, array $must): array
    {
        $letters = array_map('strtoupper', $must);
        while (count($letters) < max(self::LENGTH[$level], count($must))) {
            $letters[] = $this->letter($rng, $level);
        }
        $value = implode('', $rng->shuffle($letters));

        return [
            'script' => $this->script($accent, [['t' => 'spell', 'value' => $value, 'group' => 0, 'double' => true, 'gap' => $this->gap($level)]]),
            'answer_key' => $this->key($value, 'letters', 'Letters', 'letters', ['space', 'hyphen', 'comma'], ['category' => SpellCategory::ALPHABET->value]),
        ];
    }
}
