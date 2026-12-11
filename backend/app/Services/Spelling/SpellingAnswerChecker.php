<?php

namespace App\Services\Spelling;

use App\Services\QuestionBank\AnswerNormalizer;

/**
 * Scores one lab answer against its server-side key (architecture 4.3). Always all-or-nothing; the per-character diff and
 * the error tags are feedback only. It calls AnswerNormalizer first and adds the lab rules on top, so exam scoring is
 * untouched. The key (see SpellGenerator::key) decides what is ignored: `ignore` (space, hyphen, brackets, comma),
 * `digits_only`, `lenient_zero`, `strict_groups`, `variants` and `distractors`. Never logs the answer.
 */
class SpellingAnswerChecker
{
    private const IGNORE = ['space' => '/\s+/u', 'hyphen' => '/-/', 'brackets' => '/[()\[\]]/', 'comma' => '/,/', 'dot' => '/\./'];

    /**
     * @param  array<string, mixed>  $key
     * @return array{correct: bool, expected: string, diff: list<array{op: string, expected: ?string, actual: ?string, pos: int}>, error_tags: list<array<string, mixed>>, explanation: ?string}
     */
    public function check(array $key, string $given): array
    {
        $canonical = (string) $key['canonical'];
        $expected = $this->fold($canonical, $key);
        $actual = $this->fold($given, $key, true);
        $lenient = (bool) ($key['lenient_zero'] ?? false);
        if ($lenient && ($key['digits_only'] ?? false)) {
            $actual = str_replace('o', '0', $actual);
        }

        $accepted = array_map(fn ($v) => $this->fold((string) $v, $key), [$canonical, ...($key['variants'] ?? [])]);
        $correct = in_array($actual, $accepted, true);
        $tags = [];
        if ($correct && ($key['strict_groups'] ?? false) && $this->layout($given) !== $this->layout($canonical)) {
            $correct = false;
            $tags[] = ['tag' => 'wrong_grouping'];
        }
        $diff = $this->diff($expected, $actual);
        if ($correct) {
            return ['correct' => true, 'expected' => $canonical, 'diff' => $this->diff($actual, $actual), 'error_tags' => [], 'explanation' => null];
        }

        $tags = [...$tags, ...$this->tags($key, $diff, $actual, $given)];

        return ['correct' => false, 'expected' => $canonical, 'diff' => $diff, 'error_tags' => $tags, 'explanation' => $this->explain($diff, $tags, $actual)];
    }

    /** Confusion rows of a wrong item: (kind, expected, actual|null). Inserted letters/digits have no expected side and are skipped. @return list<array{kind: string, expected: string, actual: ?string}> */
    public function confusions(array $diff, array $tags): array
    {
        $rows = [];
        foreach ($diff as $op) {
            // Symbols (. @ - _ /) are not letters or digits to practise: no confusion row for them.
            if ($op['op'] === 'sub' || $op['op'] === 'del') {
                if (! preg_match('/^[\p{L}\p{N}]$/u', (string) $op['expected'])) {
                    continue;
                }
                $rows[] = ['kind' => ctype_digit((string) $op['expected']) ? 'DIGIT' : 'LETTER', 'expected' => (string) $op['expected'], 'actual' => $op['op'] === 'sub' ? $op['actual'] : null];
            }
        }
        foreach ($tags as $t) {
            $label = ['missing_double' => 'double', 'transposed' => 'order', 'wrong_grouping' => 'grouping'][$t['tag']] ?? null;
            if ($label !== null) {
                $rows[] = ['kind' => 'STRUCTURE', 'expected' => $label, 'actual' => null];
            }
        }

        return $rows;
    }

    /** AnswerNormalizer, then typographic marks unified and the characters the key ignores removed. */
    public function fold(string $value, array $key, bool $isAnswer = false): string
    {
        $value = AnswerNormalizer::normalize($value);
        $value = strtr($value, ['’' => "'", '‘' => "'", 'ʼ' => "'", '–' => '-', '—' => '-', '‐' => '-', '‑' => '-']);
        foreach ((array) ($key['ignore'] ?? []) as $name) {
            if (isset(self::IGNORE[$name])) {
                $value = preg_replace(self::IGNORE[$name], '', $value) ?? $value;
            }
        }

        return $value;
    }

    private function layout(string $value): string
    {
        return preg_replace('/[\s-]+/u', ' ', AnswerNormalizer::normalize($value)) ?? $value;
    }

    /**
     * Levenshtein alignment with backtrace; ties prefer match/substitute, then delete, then insert.
     *
     * @return list<array{op: string, expected: ?string, actual: ?string, pos: int}> chars in upper case; `pos` is the 0-based index in the expected text (for an insert: the index it was inserted before)
     */
    public function diff(string $expected, string $actual): array
    {
        $a = preg_split('//u', $expected, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $b = preg_split('//u', $actual, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $n = count($a);
        $m = count($b);
        $d = array_fill(0, $n + 1, array_fill(0, $m + 1, 0));
        for ($i = 0; $i <= $n; $i++) {
            $d[$i][0] = $i;
        }
        for ($j = 0; $j <= $m; $j++) {
            $d[0][$j] = $j;
        }
        for ($i = 1; $i <= $n; $i++) {
            for ($j = 1; $j <= $m; $j++) {
                $d[$i][$j] = min($d[$i - 1][$j - 1] + ($a[$i - 1] === $b[$j - 1] ? 0 : 1), $d[$i - 1][$j] + 1, $d[$i][$j - 1] + 1);
            }
        }

        $ops = [];
        $i = $n;
        $j = $m;
        $up = fn (string $c) => mb_strtoupper($c);
        while ($i > 0 || $j > 0) {
            if ($i > 0 && $j > 0 && $d[$i][$j] === $d[$i - 1][$j - 1] + ($a[$i - 1] === $b[$j - 1] ? 0 : 1)) {
                $same = $a[$i - 1] === $b[$j - 1];
                $ops[] = ['op' => $same ? 'match' : 'sub', 'expected' => $up($a[$i - 1]), 'actual' => $up($b[$j - 1]), 'pos' => $i - 1];
                $i--;
                $j--;
            } elseif ($i > 0 && $d[$i][$j] === $d[$i - 1][$j] + 1) {
                $ops[] = ['op' => 'del', 'expected' => $up($a[$i - 1]), 'actual' => null, 'pos' => $i - 1];
                $i--;
            } else {
                $ops[] = ['op' => 'ins', 'expected' => null, 'actual' => $up($b[$j - 1]), 'pos' => $i];
                $j--;
            }
        }

        return array_reverse($ops);
    }

    /** @return list<array<string, mixed>> */
    private function tags(array $key, array $diff, string $actual, string $given): array
    {
        $tags = [];
        $folded = fn ($v) => $this->fold((string) $v, $key);
        foreach ((array) ($key['distractors'] ?? []) as $dis) {
            if ($actual !== '' && $folded($dis) === $actual) {
                $tags[] = ['tag' => 'distractor_taken'];
            }
        }
        if (($key['digits_only'] ?? false) && preg_match('/\p{L}/u', $actual)) {
            $tags[] = ['tag' => str_contains($actual, 'o') ? 'letter_o_for_zero' : 'letter_in_digit_field'];
        }

        if (in_array($key['field'] ?? '', ['email', 'url'], true) && preg_match('/\b(dot|at|hyphen|dash|underscore|slash)\b/', AnswerNormalizer::normalize($given))) {
            $tags[] = ['tag' => 'symbol_word'];
        }
        if (($key['needs_meridiem'] ?? false) && ! preg_match('/am|pm|^(?:0\d|1[3-9]|2[0-3])[:.]?\d{2}$/', $actual) && $actual !== '') {
            $tags[] = ['tag' => 'missing_meridiem'];
        }

        $skip = [];
        $count = count($diff);
        for ($k = 0; $k + 1 < $count; $k++) { // adjacent characters swapped
            [$x, $y] = [$diff[$k], $diff[$k + 1]];
            if ($x['op'] === 'sub' && $y['op'] === 'sub' && $x['expected'] === $y['actual'] && $y['expected'] === $x['actual'] && $x['expected'] !== $y['expected']) {
                $tags[] = ['tag' => 'transposed', 'at' => $x['pos'] + 1, 'chars' => $x['expected'].$y['expected']];
                $skip[$k] = $skip[$k + 1] = true;
            }
        }
        foreach ($diff as $k => $op) {
            if (isset($skip[$k])) {
                continue;
            }
            if ($op['op'] === 'sub') {
                $isDigit = ctype_digit((string) $op['expected']) && ctype_digit((string) $op['actual']);
                $isLetter = ! ctype_digit((string) $op['expected']) && ! ctype_digit((string) $op['actual']);
                $tags[] = ['tag' => $isDigit ? 'digit_swap' : ($isLetter ? 'letter_swap' : 'letter_digit_mix'), 'expected' => $op['expected'], 'actual' => $op['actual']];
            } elseif ($op['op'] === 'del') {
                $prev = $diff[$k - 1] ?? null;
                $next = $diff[$k + 1] ?? null;
                $beside = fn ($o) => $o !== null && $o['op'] === 'match' && $o['expected'] === $op['expected'];
                if (($beside($prev) || $beside($next)) && ! ctype_digit((string) $op['expected'])) {
                    $tags[] = ['tag' => 'missing_double', 'letter' => $op['expected']];
                }
            }
        }

        return $tags;
    }

    private function explain(array $diff, array $tags, string $actual): string
    {
        if ($actual === '') {
            return 'No answer was given.';
        }
        $names = array_column($tags, 'tag');
        foreach ([
            'letter_o_for_zero' => 'Type the digit 0, not the letter O.',
            'letter_in_digit_field' => 'This field takes digits only.',
            'distractor_taken' => 'You wrote the value the speaker corrected. Listen for the final one.',
            'wrong_grouping' => 'The digits are right but grouped differently.',
            'symbol_word' => 'Type the symbols (@ . - _ /), not the words dot, at, hyphen, underscore or slash.',
            'missing_meridiem' => 'Add am or pm: the speaker gave the time of day.',
        ] as $tag => $text) {
            if (in_array($tag, $names, true)) {
                return $text;
            }
        }
        foreach ($tags as $t) {
            if ($t['tag'] === 'transposed') {
                return "Two characters are swapped at position {$t['at']}: the answer has {$t['chars']}.";
            }
            if ($t['tag'] === 'missing_double') {
                return "A doubled letter is missing: the answer has {$t['letter']}{$t['letter']}.";
            }
        }
        foreach ($diff as $op) {
            if ($op['op'] === 'sub') {
                return 'Position '.($op['pos'] + 1).": you typed {$op['actual']}, the answer has {$op['expected']}.";
            }
            if ($op['op'] === 'del') {
                return 'Position '.($op['pos'] + 1).": the character {$op['expected']} is missing.";
            }
            if ($op['op'] === 'ins') {
                return "There is an extra character {$op['actual']}.";
            }
        }

        return 'The answer does not match.';
    }
}
