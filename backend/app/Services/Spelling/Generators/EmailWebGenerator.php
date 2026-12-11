<?php

namespace App\Services\Spelling\Generators;

use App\Enums\SpellCategory;
use App\Services\Games\SeededRandom;

/**
 * SPL-06: an email address or a web address read out with its symbols ("dot", "at", "hyphen"/"dash", "underscore",
 * "slash"). Hosts come from EMAIL_DOMAIN pool entries and are refused unless they sit under the domains reserved for
 * examples (RFC 2606); local parts are built from the NAME pool, so no real address is ever produced. Levels: 1 `beth@`,
 * 2 `beth.hall@`, 3 `_` or `-` instead of the dot, 4 digits and web addresses with one path part, 5 two path parts.
 */
class EmailWebGenerator extends SpellGenerator
{
    public const RESERVED_HOST = '/^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/';

    public function category(): SpellCategory
    {
        return SpellCategory::EMAIL_WEB;
    }

    public static function isReservedHost(string $host): bool
    {
        return (bool) preg_match(self::RESERVED_HOST, strtolower($host));
    }

    protected function item(SeededRandom $rng, int $level, string $accent, array $pools): array
    {
        $hosts = $this->entries($pools, SpellCategory::EMAIL_DOMAIN, $accent, $level);
        $firsts = $this->names($this->entries($pools, SpellCategory::NAME, $accent, $level, 'first'));
        $lasts = $this->names($this->entries($pools, SpellCategory::NAME, $accent, $level, 'surname'));
        $filler = $this->filler($rng, $level);
        if ($hosts === [] || $firsts === [] || $lasts === []) {
            throw $this->notAvailable('email or web address');
        }
        $host = strtolower($this->pick($rng, $hosts)['value']);
        if (! self::isReservedHost($host)) {
            throw new \LogicException('Email domain outside the reserved example domains.');
        }
        $first = $this->pick($rng, $firsts);
        $last = $this->pick($rng, $lasts);
        $joiner = $level >= 3 ? $this->pick($rng, ['_', '-']) : '.';
        $dash = $rng->int(2) === 0; // "dash" instead of "hyphen" in speech
        $digits = $level >= 4 ? (string) (10 + $rng->int(90)) : '';
        $url = $level >= 4 && $rng->int(2) === 0;

        $sym = fn (string $s) => ['t' => 'symbol', 'value' => $s, 'gap' => 300] + ($s === '-' && $dash ? ['say' => 'dash'] : []);
        $spell = fn (string $v) => ['t' => 'spell', 'value' => $v, 'group' => 0, 'double' => true, 'gap' => $this->gap($level)];
        $hostTokens = [];
        foreach (explode('.', $host) as $i => $label) {
            $i > 0 && $hostTokens[] = $sym('.');
            $hostTokens[] = ['t' => 'word', 'value' => $label];
        }

        if ($url) {
            $path = $level >= 5 ? [$first, $last.$digits] : [$first];
            $tokens = [...$filler, ...$this->say('carrier.web'), ...$hostTokens];
            foreach ($path as $part) {
                array_push($tokens, $sym('/'), $spell($part));
            }
            $canonical = $host.'/'.implode('/', $path);
            $key = $this->key($canonical, 'url', 'Web address', 'text', ['space'], ['variants' => ['https://'.$canonical, 'http://'.$canonical]]);
        } else {
            $parts = $level === 1 ? [$first] : [$first, $last.$digits];
            $tokens = [...$filler, ...$this->say('carrier.email'), $spell($parts[0])];
            if (isset($parts[1])) {
                array_push($tokens, $sym($joiner), $spell($parts[1]));
            }
            array_push($tokens, $sym('@'), ...$hostTokens);
            $canonical = implode($joiner, $parts).'@'.$host;
            $key = $this->key($canonical, 'email', 'Email address', 'text', ['space']);
        }

        return ['script' => $this->script($accent, $tokens), 'answer_key' => $key];
    }

    /** Lower-case letters only (hyphens and apostrophes dropped), so a part never clashes with the symbols. @return list<string> */
    private function names(array $entries): array
    {
        $out = [];
        foreach ($entries as $e) {
            $n = strtolower(preg_replace('/[^A-Za-z]/', '', $e['value']) ?? '');
            if ($n !== '') {
                $out[] = $n;
            }
        }

        return array_values(array_unique($out));
    }
}
