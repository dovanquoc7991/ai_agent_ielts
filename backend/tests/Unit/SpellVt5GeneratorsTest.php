<?php

namespace Tests\Unit;

use App\Services\Spelling\Generators\DateTimeGenerator;
use App\Services\Spelling\Generators\EmailWebGenerator;
use App\Services\Spelling\Generators\WeakSpotGenerator;
use App\Services\Spelling\SpellingAnswerChecker;
use App\Services\Spelling\SpokenForms;
use Tests\TestCase;

/** VT-5 generators: dates and times, emails and web addresses, adaptive weak-spot selection. All pure and seeded. */
class SpellVt5GeneratorsTest extends TestCase
{
    private const ALL = ['en-GB', 'en-AU', 'en-US'];

    private function e(string $v, array $tags, int $d = 1): array
    {
        return ['value' => $v, 'difficulty' => $d, 'locale_tags' => $tags, 'spoken_hint' => null];
    }

    private function pools(): array
    {
        $names = [];
        foreach (['Beth', 'Vera', 'Bob', 'Adam', 'Dina'] as $n) {
            $names[] = $this->e($n, [...self::ALL, 'first']);
        }
        foreach (['Hall', 'Webb', 'Moore', 'Clark'] as $n) {
            $names[] = $this->e($n, [...self::ALL, 'surname']);
        }

        return ['NAME' => $names, 'STREET' => [], 'TOWN' => [], 'POSTCODE_PATTERN' => [],
            'EMAIL_DOMAIN' => [$this->e('example.com', self::ALL), $this->e('example.org', self::ALL), $this->e('www.example.net', self::ALL, 3)],
            'PHONE_FORMAT' => [$this->e('07700 900###', ['en-GB']), $this->e('02 5550 ####', ['en-AU']), $this->e('212 555 01##', ['en-US'])]];
    }

    public function test_date_and_time_are_deterministic_and_the_key_accepts_its_variants(): void
    {
        $checker = new SpellingAnswerChecker;
        foreach (self::ALL as $accent) {
            foreach ([1, 2, 3, 4, 5] as $level) {
                $a = (new DateTimeGenerator)->generate($level, $accent, 99 + $level, 12, $this->pools());
                $this->assertSame($a, (new DateTimeGenerator)->generate($level, $accent, 99 + $level, 12, $this->pools()));
                foreach ($a as $item) {
                    $key = $item['answer_key'];
                    $this->assertSame('DATE_TIME', $key['category']);
                    $this->assertTrue($checker->check($key, $key['canonical'])['correct']);
                    foreach ($key['variants'] as $v) {
                        $this->assertTrue($checker->check($key, $v)['correct'], "{$key['canonical']} accepts $v");
                    }
                    foreach ($key['distractors'] as $d) {
                        $this->assertFalse($checker->check($key, $d)['correct']);
                    }
                    $this->assertNotEmpty(SpokenForms::utterances($item['script']));
                }
            }
        }
    }

    public function test_spoken_dates_and_times_per_accent(): void
    {
        $this->assertSame('the fifteenth of March', SpokenForms::dateWords(15, 3, null, 'en-GB'));
        $this->assertSame('March fifteenth', SpokenForms::dateWords(15, 3, null, 'en-US'));
        $this->assertSame('the twenty-second of March, twenty twenty-six', SpokenForms::dateWords(22, 3, 2026, 'en-AU'));
        $this->assertSame('nineteen ninety-eight', SpokenForms::year(1998));
        $this->assertSame('two thousand and five', SpokenForms::year(2005));
        $this->assertSame('quarter past seven', SpokenForms::timeWords(7, 15, null, 'past', 'en-GB'));
        $this->assertSame('a quarter after seven', SpokenForms::timeWords(7, 15, null, 'past', 'en-US'));
        $this->assertSame('ten to six', SpokenForms::timeWords(5, 50, null, 'past', 'en-AU'));
        $this->assertSame('seven oh five', SpokenForms::timeWords(7, 5, null, 'digits', 'en-GB'));
        $this->assertSame("three o'clock pee em", SpokenForms::timeWords(3, 0, 'pm', 'digits', 'en-GB'));
        $this->assertSame('half past seven in the evening', SpokenForms::timeWords(7, 30, 'pm', 'past', 'en-GB', true));
    }

    public function test_time_without_am_pm_is_tagged_when_the_item_has_one(): void
    {
        $key = ['canonical' => '7:30 pm', 'variants' => ['7.30 pm'], 'ignore' => ['space'], 'needs_meridiem' => true, 'field' => 'time'];
        $res = (new SpellingAnswerChecker)->check($key, '7:30');
        $this->assertFalse($res['correct']);
        $this->assertContains('missing_meridiem', array_column($res['error_tags'], 'tag'));
        $this->assertTrue((new SpellingAnswerChecker)->check($key, '7:30PM')['correct']);
    }

    public function test_email_and_web_use_only_reserved_hosts_and_never_a_real_looking_domain(): void
    {
        foreach (self::ALL as $accent) {
            foreach ([1, 2, 3, 4, 5] as $level) {
                $items = (new EmailWebGenerator)->generate($level, $accent, 5 + $level, 12, $this->pools());
                $this->assertSame($items, (new EmailWebGenerator)->generate($level, $accent, 5 + $level, 12, $this->pools()));
                foreach ($items as $item) {
                    $c = $item['answer_key']['canonical'];
                    $host = str_contains($c, '@') ? substr($c, strpos($c, '@') + 1) : explode('/', $c)[0];
                    $this->assertTrue(EmailWebGenerator::isReservedHost($host), $c);
                    $this->assertSame('EMAIL_WEB', $item['answer_key']['category']);
                    $this->assertSame($c, strtolower($c));
                }
            }
        }
        $pools = $this->pools();
        $pools['EMAIL_DOMAIN'] = [$this->e('gmail.com', self::ALL)];
        $this->expectException(\LogicException::class);
        (new EmailWebGenerator)->generate(1, 'en-GB', 1, 1, $pools);
    }

    public function test_email_script_speaks_symbols_and_the_checker_flags_symbol_words(): void
    {
        $item = (new EmailWebGenerator)->generate(3, 'en-GB', 11, 1, $this->pools())[0];
        $spoken = implode(' ', array_column(SpokenForms::utterances($item['script']), 'text'));
        $this->assertStringContainsString(' at ', $spoken);
        $this->assertStringContainsString(' dot ', $spoken);

        $checker = new SpellingAnswerChecker;
        $key = $item['answer_key'];
        $res = $checker->check($key, 'beth dot hall at example dot com');
        $this->assertFalse($res['correct']);
        $this->assertContains('symbol_word', array_column($res['error_tags'], 'tag'));
        $this->assertStringContainsString('symbols', (string) $res['explanation']);
        // A wrong symbol is a mistake, but never a letter/digit confusion row.
        $wrong = $checker->check(['canonical' => 'a_b@example.com', 'ignore' => ['space'], 'field' => 'email'], 'a-b@example.com');
        $this->assertFalse($wrong['correct']);
        $this->assertSame([], $checker->confusions($wrong['diff'], $wrong['error_tags']));
    }

    public function test_weak_spot_selection_is_deterministic_by_seed_and_biased_to_the_pair(): void
    {
        $pairs = [['kind' => 'LETTER', 'expected' => 'B', 'actual' => 'V']];
        $gen = new WeakSpotGenerator($pairs);
        $a = $gen->generate(3, 'en-GB', 1234, 10, $this->pools());
        $this->assertSame($a, (new WeakSpotGenerator($pairs))->generate(3, 'en-GB', 1234, 10, $this->pools()));
        $this->assertNotSame($a, $gen->generate(3, 'en-GB', 1235, 10, $this->pools()));
        $this->assertCount(10, $a);

        $share = (int) ceil(10 * (int) config('vocabulary.lab.weak_share_pct') / 100);
        $withB = array_filter($a, fn ($i) => stripos($i['answer_key']['canonical'], 'B') !== false);
        $flagged = array_filter($a, fn ($i) => $i['answer_key']['weak'] ?? false);
        $this->assertGreaterThanOrEqual($share, count($flagged));
        $this->assertGreaterThanOrEqual($share, count($withB));
        foreach ($flagged as $i) {
            $this->assertStringContainsStringIgnoringCase('B', $i['answer_key']['canonical']);
        }
        $this->assertGreaterThan(1, count(array_unique(array_column(array_column($a, 'answer_key'), 'category'))), 'weak items and the rest span categories');
    }

    public function test_digit_pairs_bias_phone_numbers_and_no_data_falls_back_to_ordinary_items(): void
    {
        $items = (new WeakSpotGenerator([['kind' => 'DIGIT', 'expected' => '7', 'actual' => '1']]))->generate(2, 'en-GB', 77, 10, $this->pools());
        $weak = array_filter($items, fn ($i) => $i['answer_key']['weak'] ?? false);
        $this->assertGreaterThanOrEqual(6, count($weak));
        foreach ($weak as $i) {
            $this->assertSame('PHONE', $i['answer_key']['category']);
            $this->assertStringContainsString('7', $i['answer_key']['canonical']);
        }

        $none = (new WeakSpotGenerator([]))->generate(2, 'en-GB', 77, 10, $this->pools());
        $this->assertCount(10, $none);
        $this->assertSame([], array_filter($none, fn ($i) => $i['answer_key']['weak'] ?? false));
    }
}
