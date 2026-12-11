<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;

/**
 * SPL-02: a first name, a surname, or both (level 3+), spelled letter by letter ("double L" in UK/AU). Pool entries are
 * tagged `first` or `surname` in `locale_tags` next to the accents.
 */
class NameGenerator extends SpellGenerator
{
    public function category(): SpellCategory
    {
        return SpellCategory::NAME;
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $firsts = $this->plain($this->entries($pools, SpellCategory::NAME, $accent, $level, 'first'), $level);
        $lasts = $this->plain($this->entries($pools, SpellCategory::NAME, $accent, $level, 'surname'), $level);
        $filler = $this->filler($rng, $level);
        $kind = $level >= 3 ? 'full' : $this->pick($rng, ['first', 'surname']);
        if ($firsts === [] || $lasts === []) {
            throw $this->notAvailable('name');
        }
        $first = $this->pick($rng, $firsts);
        $last = $this->pick($rng, $lasts);
        $gap = $this->gap($level);
        $spoken = fn (array $e) => ['t' => 'word', 'value' => $e['value']] + ($e['spoken_hint'] ? ['spoken' => $e['spoken_hint']] : []);
        $spell = fn (array $e, int $group) => ['t' => 'spell', 'value' => $e['value'], 'group' => $group, 'double' => $level >= 2, 'gap' => $gap];

        if ($kind === 'full') {
            $tokens = [...$filler, ...$this->say('carrier.first_name'), $spell($first, 0), $this->pause(500),
                ...$this->say('carrier.surname'), $spell($last, 1)];
            $canonical = $first['value'].' '.$last['value'];
            $label = 'Full name';
        } else {
            $e = $kind === 'first' ? $first : $last;
            $tokens = [...$filler, ...$this->say('carrier.name', $level >= 3), $spoken($e), $this->pause(400), $spell($e, 0)];
            $canonical = $e['value'];
            $label = $kind === 'first' ? 'First name' : 'Surname';
        }

        return [
            'script' => $this->script($accent, $tokens),
            'answer_key' => $this->key($canonical, $kind, $label, 'text', ['space'], ['variants' => $this->variants($canonical)]),
        ];
    }

    /** Level 1 has no doubled letters (architecture 4.2), unless that would empty the list. */
    private function plain(array $entries, int $level): array
    {
        $plain = $level === 1 ? array_values(array_filter($entries, fn ($e) => ! preg_match('/(.)\1/i', $e['value']))) : $entries;

        return $plain !== [] ? $plain : $entries;
    }

    /** Hyphen and apostrophe are optional only when listed here (architecture 4.3). @return list<string> */
    private function variants(string $canonical): array
    {
        $plain = str_replace(['-', "'", '’'], ['', '', ''], $canonical);

        return $plain !== $canonical ? [$plain, str_replace('-', ' ', $canonical)] : [];
    }
}
