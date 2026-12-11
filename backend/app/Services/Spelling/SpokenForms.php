<?php

namespace App\Services\Spelling;

/**
 * The single place that knows how a script is spoken (architecture 3.4): letter names, digit names, "double/triple",
 * "oh" vs "zero" and the curated carrier phrases, per accent. A script is turned into `utterances`: plain strings the
 * client can hand to speech synthesis one by one, each with the pause (ms) that follows it. Clips can replace this
 * later: a token may carry an optional `clip` id (ignored here).
 */
final class SpokenForms
{
    public const ACCENTS = ['en-GB', 'en-AU', 'en-US'];

    /** Phonetic respellings, because a synthesiser reads a bare "A" as the article and "I" as a pronoun. */
    private const LETTERS = [
        'A' => 'ay', 'B' => 'bee', 'C' => 'see', 'D' => 'dee', 'E' => 'ee', 'F' => 'eff', 'G' => 'jee', 'H' => 'aitch', 'I' => 'eye',
        'J' => 'jay', 'K' => 'kay', 'L' => 'el', 'M' => 'em', 'N' => 'en', 'O' => 'oh', 'P' => 'pee', 'Q' => 'queue', 'R' => 'ar',
        'S' => 'ess', 'T' => 'tee', 'U' => 'you', 'V' => 'vee', 'W' => 'double you', 'X' => 'ex', 'Y' => 'why', 'Z' => 'zed',
    ];

    private const DIGITS = ['0' => 'zero', '1' => 'one', '2' => 'two', '3' => 'three', '4' => 'four', '5' => 'five', '6' => 'six', '7' => 'seven', '8' => 'eight', '9' => 'nine'];

    private const CARRIERS = [
        'carrier.first_name' => 'The first name is',
        'carrier.surname' => 'And the surname is',
        'carrier.name' => 'The name is',
        'carrier.phone' => 'My number is',
        'carrier.house' => 'The house number is',
        'carrier.street' => 'The street is',
        'carrier.town' => 'The town is',
        'carrier.postcode' => 'The postcode is',
        'carrier.zip' => 'The zip code is',
        'correction.sorry' => 'sorry, that\'s',
        'filler.um' => 'um',
        'carrier.date' => 'The date is',
        'carrier.time' => 'The time is',
        'carrier.email' => 'My email address is',
        'carrier.web' => 'The website is',
    ];

    private const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    private const ORDINALS = [1 => 'first', 2 => 'second', 3 => 'third', 4 => 'fourth', 5 => 'fifth', 6 => 'sixth', 7 => 'seventh', 8 => 'eighth',
        9 => 'ninth', 10 => 'tenth', 11 => 'eleventh', 12 => 'twelfth', 13 => 'thirteenth', 14 => 'fourteenth', 15 => 'fifteenth', 16 => 'sixteenth',
        17 => 'seventeenth', 18 => 'eighteenth', 19 => 'nineteenth', 20 => 'twentieth', 30 => 'thirtieth'];

    /** Symbol words of emails and web addresses (SPL-06). */
    private const SYMBOLS = ['.' => 'dot', '@' => 'at', '-' => 'hyphen', '_' => 'underscore', '/' => 'slash'];

    private const TENS = [2 => 'twenty', 3 => 'thirty', 4 => 'forty', 5 => 'fifty', 6 => 'sixty', 7 => 'seventy', 8 => 'eighty', 9 => 'ninety'];

    private const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
        'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];

    private const SAY_PAUSE_MS = 250;

    public static function accent(string $accent): string
    {
        return in_array($accent, self::ACCENTS, true) ? $accent : 'en-GB';
    }

    public static function usesDouble(string $accent): bool
    {
        return self::accent($accent) !== 'en-US';
    }

    /** "oh" in UK, "zero" in AU and US; a script may override it per digits token. */
    public static function defaultZero(string $accent): string
    {
        return self::accent($accent) === 'en-GB' ? 'oh' : 'zero';
    }

    public static function letter(string $letter, string $accent): string
    {
        $l = strtoupper($letter);
        if ($l === 'Z' && self::accent($accent) === 'en-US') {
            return 'zee';
        }

        return self::LETTERS[$l] ?? mb_strtolower($letter);
    }

    public static function digit(string $digit, string $zero): string
    {
        return $digit === '0' && $zero === 'oh' ? 'oh' : (self::DIGITS[$digit] ?? $digit);
    }

    public static function carrier(string $id): string
    {
        return self::CARRIERS[$id] ?? '';
    }

    /** Cardinal number words for 0..999 ("fifteen", "one hundred and five"). */
    public static function cardinal(int $n): string
    {
        if ($n < 20) {
            return self::SMALL[max(0, $n)];
        }
        if ($n < 100) {
            return self::TENS[intdiv($n, 10)].($n % 10 ? '-'.self::SMALL[$n % 10] : '');
        }

        return self::SMALL[intdiv($n, 100)].' hundred'.($n % 100 ? ' and '.self::cardinal($n % 100) : '');
    }

    public static function monthName(int $month): string
    {
        return self::MONTHS[max(1, min(12, $month)) - 1];
    }

    /** "fifteenth", "twenty-second" for 1..31. */
    public static function ordinal(int $n): string
    {
        return self::ORDINALS[$n] ?? ($n > 20 && $n < 40 ? self::TENS[intdiv($n, 10)].'-'.self::ORDINALS[$n % 10] : (string) $n);
    }

    /** "twenty twenty-six", "nineteen ninety-eight", "two thousand and five". */
    public static function year(int $year): string
    {
        $hi = intdiv($year, 100);
        $lo = $year % 100;
        if ($year >= 2000 && $year < 2010) {
            return 'two thousand'.($lo ? ' and '.self::cardinal($lo) : '');
        }

        return self::cardinal($hi).' '.($lo === 0 ? 'hundred' : ($lo < 10 ? 'oh '.self::cardinal($lo) : self::cardinal($lo)));
    }

    /** UK/AU "the fifteenth of March, twenty twenty-six"; US "March fifteenth, twenty twenty-six". */
    public static function dateWords(int $day, int $month, ?int $year, string $accent): string
    {
        $words = self::usesDouble($accent)
            ? 'the '.self::ordinal($day).' of '.self::monthName($month)
            : self::monthName($month).' '.self::ordinal($day);

        return $words.($year !== null ? ', '.self::year($year) : '');
    }

    /**
     * Clock time as spoken. `style` digits: "seven thirty", "seven oh five", "three o'clock"; `past`: "quarter past seven",
     * "ten to six" (US: "a quarter after seven", "a quarter to eight"; other minutes stay in digits). `mer` (am|pm) is
     * spoken as letters, or as "in the morning/afternoon/evening" when `period` is true.
     */
    public static function timeWords(int $h, int $m, ?string $mer, string $style, string $accent, bool $period = false): string
    {
        $digits = $m === 0 ? self::cardinal($h)." o'clock" : self::cardinal($h).' '.($m < 10 ? 'oh '.self::cardinal($m) : self::cardinal($m));
        $text = $digits;
        if ($style === 'past') {
            $uk = self::usesDouble($accent);
            $next = $h % 12 + 1;
            $text = match (true) {
                $m === 0 => $digits,
                $m === 15 => ($uk ? 'quarter past ' : 'a quarter after ').self::cardinal($h),
                $m === 30 => 'half past '.self::cardinal($h),
                $m === 45 => ($uk ? 'quarter to ' : 'a quarter to ').self::cardinal($next),
                $m % 5 === 0 && $m < 30 && $uk => self::cardinal($m).' past '.self::cardinal($h),
                $m % 5 === 0 && $m > 30 && $uk => self::cardinal(60 - $m).' to '.self::cardinal($next),
                default => $digits,
            };
        }
        if ($mer === null) {
            return $text;
        }
        if ($period) {
            return $text.($mer === 'am' ? ' in the morning' : ($h === 12 || $h <= 5 ? ' in the afternoon' : ' in the evening'));
        }

        return $text.' '.($mer === 'am' ? 'ay em' : 'pee em');
    }

    /**
     * Turns a script into utterances.
     *
     * @param  array{v?: int, locale?: string, tokens?: list<array<string, mixed>>}  $script
     * @return list<array{text: string, pause_ms: int}>
     */
    public static function utterances(array $script): array
    {
        $accent = self::accent((string) ($script['locale'] ?? 'en-GB'));
        $out = [];
        foreach ($script['tokens'] ?? [] as $t) {
            $gap = (int) ($t['gap'] ?? 400);
            switch ($t['t'] ?? '') {
                case 'say':
                    if (($text = self::carrier((string) $t['phrase'])) !== '') {
                        $out[] = ['text' => $text, 'pause_ms' => self::SAY_PAUSE_MS];
                    }
                    break;
                case 'word':
                    $out[] = ['text' => (string) ($t['spoken'] ?? $t['value']), 'pause_ms' => self::SAY_PAUSE_MS * 2];
                    break;
                case 'number':
                    $out[] = ['text' => self::cardinal((int) $t['value']), 'pause_ms' => self::SAY_PAUSE_MS * 2];
                    break;
                case 'spell':
                    array_push($out, ...self::spell((string) $t['value'], $accent, (bool) ($t['double'] ?? false), $gap));
                    break;
                case 'digits':
                    array_push($out, ...self::digits((string) $t['value'], (array) ($t['groups'] ?? []), (string) ($t['zero'] ?? self::defaultZero($accent)),
                        (bool) ($t['multiples'] ?? false), $accent, $gap));
                    break;
                case 'symbol': // `say` may override the word ("dash" for the hyphen)
                    $out[] = ['text' => (string) ($t['say'] ?? self::SYMBOLS[$t['value']] ?? $t['value']), 'pause_ms' => $gap];
                    break;
                case 'date':
                    $out[] = ['text' => self::dateWords((int) $t['day'], (int) $t['month'], isset($t['year']) ? (int) $t['year'] : null, $accent),
                        'pause_ms' => self::SAY_PAUSE_MS * 2];
                    break;
                case 'time':
                    $out[] = ['text' => self::timeWords((int) $t['h'], (int) $t['m'], $t['mer'] ?? null, (string) ($t['style'] ?? 'digits'), $accent, (bool) ($t['period'] ?? false)),
                        'pause_ms' => self::SAY_PAUSE_MS * 2];
                    break;
                case 'pause':
                    if ($out !== []) {
                        $out[count($out) - 1]['pause_ms'] += (int) $t['ms'];
                    }
                    break;
            }
        }

        return $out;
    }

    /** One utterance per letter, so an engine cannot merge them; "double L" for a pair when `double` and the accent uses it. @return list<array{text: string, pause_ms: int}> */
    public static function spell(string $value, string $accent, bool $double, int $gap): array
    {
        $chars = preg_split('//u', preg_replace('/[^\p{L}\p{N}]/u', '', $value) ?? '', -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $out = [];
        for ($i = 0; $i < count($chars); $i++) {
            $c = $chars[$i];
            if ($double && self::usesDouble($accent) && ($chars[$i + 1] ?? null) !== null && mb_strtolower($chars[$i + 1]) === mb_strtolower($c)) {
                $out[] = ['text' => 'double '.self::letter($c, $accent), 'pause_ms' => $gap];
                $i++;

                continue;
            }
            $out[] = ['text' => ctype_digit($c) ? self::digit($c, 'zero') : self::letter($c, $accent), 'pause_ms' => $gap];
        }

        return $out;
    }

    /**
     * @param  list<int>  $groups  group sizes; empty = one group
     * @return list<array{text: string, pause_ms: int}>
     */
    public static function digits(string $value, array $groups, string $zero, bool $multiples, string $accent, int $gap): array
    {
        $digits = preg_replace('/\D/', '', $value) ?? '';
        $groups = $groups === [] ? [strlen($digits)] : $groups;
        $groupGap = (int) round($gap * (float) config('vocabulary.lab.group_gap_factor', 2.5));
        $out = [];
        $offset = 0;
        foreach ($groups as $size) {
            $chunk = substr($digits, $offset, (int) $size);
            $offset += (int) $size;
            $n = strlen($chunk);
            for ($i = 0; $i < $n;) {
                $run = 1;
                while ($i + $run < $n && $chunk[$i + $run] === $chunk[$i]) {
                    $run++;
                }
                $word = self::digit($chunk[$i], $zero);
                if ($multiples && self::usesDouble($accent) && $run >= 2) {
                    $take = $run === 3 ? 3 : 2;
                    $out[] = ['text' => ($take === 3 ? 'triple ' : 'double ').$word, 'pause_ms' => $gap];
                    $i += $take;
                } else {
                    $out[] = ['text' => $word, 'pause_ms' => $gap];
                    $i++;
                }
            }
            if ($out !== []) {
                $out[count($out) - 1]['pause_ms'] = $groupGap;
            }
        }

        return $out;
    }
}
