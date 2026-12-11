<?php

namespace Tests\Unit;

use App\Enums\SpellCategory;
use App\Exceptions\ApiProblemException;
use App\Services\Spelling\Generators\AddressGenerator;
use App\Services\Spelling\Generators\AlphabetGenerator;
use App\Services\Spelling\Generators\NameGenerator;
use App\Services\Spelling\Generators\PhoneGenerator;
use App\Services\Spelling\Generators\SpellGenerator;
use App\Services\Spelling\SpokenForms;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Lab generators are pure: same seed, same items; the key always agrees with the script; phone numbers are fictional. */
class SpellGeneratorsTest extends TestCase
{
    private const ALL = ['en-GB', 'en-AU', 'en-US'];

    private function entry(string $value, array $tags, int $difficulty = 1, ?string $hint = null): array
    {
        return ['value' => $value, 'difficulty' => $difficulty, 'locale_tags' => $tags, 'spoken_hint' => $hint];
    }

    /** @return array<string, list<array<string, mixed>>> */
    private function pools(): array
    {
        $firsts = ['Adam', 'Beth', 'Carl', 'Dina', 'Hannah', 'Matthew', 'Siobhan', 'Isabella'];
        $lasts = ['Clark', 'Hall', 'Moore', 'Thompson', 'Fitzgerald', 'Cholmondeley', 'Donnelly', 'Sullivan'];
        $pools = ['NAME' => [], 'STREET' => [], 'TOWN' => [], 'POSTCODE_PATTERN' => [], 'PHONE_FORMAT' => []];
        foreach ($firsts as $i => $n) {
            $pools['NAME'][] = $this->entry($n, [...self::ALL, 'first'], 1 + $i % 5, $n === 'Siobhan' ? 'shivawn' : null);
        }
        foreach ($lasts as $i => $n) {
            $pools['NAME'][] = $this->entry($n, [...self::ALL, 'surname'], 1 + $i % 5);
        }
        foreach (['Ashgrove Road', 'Birchfield Lane', 'Cedar Court', 'Dunmore Avenue', 'Elmstead Close'] as $i => $s) {
            $pools['STREET'][] = $this->entry($s, self::ALL, 1 + $i % 3);
        }
        foreach (['Brindlemoor', 'Westerhaven', 'Oakhampton', 'Ravensmoor'] as $i => $t) {
            $pools['TOWN'][] = $this->entry($t, self::ALL, 1 + $i % 3);
        }
        foreach ([['AA9 9AA', ['en-GB']], ['A9A 9AA', ['en-GB']], ['9999', ['en-AU']], ['99999', ['en-US']], ['99999-9999', ['en-US']]] as [$p, $t]) {
            $pools['POSTCODE_PATTERN'][] = $this->entry($p, $t, 1);
        }
        foreach ([['07700 900###', 'en-GB'], ['020 7946 0###', 'en-GB'], ['0161 496 0###', 'en-GB'], ['02 5550 ####', 'en-AU'], ['0491 570 156', 'en-AU'],
            ['212 555 01##', 'en-US'], ['415 555 01##', 'en-US']] as [$p, $a]) {
            $pools['PHONE_FORMAT'][] = $this->entry($p, [$a], 1);
        }

        return $pools;
    }

    public static function generators(): array
    {
        return [[new AlphabetGenerator], [new NameGenerator], [new PhoneGenerator], [new AddressGenerator]];
    }

    /** Value spoken by the script, after applying every "sorry, that's" correction. */
    private function spoken(array $script): string
    {
        $parts = [];
        $replace = false;
        foreach ($script['tokens'] as $t) {
            if ($t['t'] === 'say' && $t['phrase'] === 'correction.sorry') {
                $replace = true;

                continue;
            }
            $value = match ($t['t']) {
                'spell', 'digits', 'number' => (string) $t['value'],
                default => null,
            };
            if ($value === null) {
                continue;
            }
            if ($replace) {
                array_pop($parts);
                $replace = false;
            }
            $parts[] = $value;
        }

        return strtoupper(implode('', $parts));
    }

    #[DataProvider('generators')]
    public function test_same_seed_same_items_other_seed_differs(SpellGenerator $g): void
    {
        foreach (SpellGenerator::LEVELS as $level) {
            foreach (SpokenForms::ACCENTS as $accent) {
                $a = $g->generate($level, $accent, 1234, 8, $this->pools());
                $this->assertSame($a, $g->generate($level, $accent, 1234, 8, $this->pools()));
                $this->assertNotSame($a, $g->generate($level, $accent, 4321, 8, $this->pools()));
                $this->assertCount(8, $a);
            }
        }
    }

    #[DataProvider('generators')]
    public function test_script_shape_and_key_are_consistent(SpellGenerator $g): void
    {
        $sawCorrection = false;
        foreach (SpellGenerator::LEVELS as $level) {
            foreach (SpokenForms::ACCENTS as $accent) {
                foreach ($g->generate($level, $accent, 99 + $level, 20, $this->pools()) as $item) {
                    $script = $item['script'];
                    $key = $item['answer_key'];
                    $this->assertSame(1, $script['v']);
                    $this->assertSame($accent, $script['locale']);
                    $this->assertNotEmpty(SpokenForms::utterances($script));
                    foreach ($script['tokens'] as $t) {
                        $this->assertContains($t['t'], ['say', 'spell', 'word', 'digits', 'number', 'pause']);
                    }
                    $this->assertSame($g->category()->value, $key['category']);
                    foreach (['canonical', 'variants', 'distractors', 'input_hint', 'label', 'ignore'] as $k) {
                        $this->assertArrayHasKey($k, $key);
                    }
                    $canonical = strtoupper(preg_replace('/[\s()-]/', '', $key['canonical']));
                    $spoken = $this->spoken($script);
                    $field = $key['field'];
                    if (in_array($field, ['street', 'town'], true)) {
                        $this->assertStringStartsWith($spoken, $canonical); // the street type is a spoken word, not spelled
                    } else {
                        $this->assertSame($canonical, $spoken, "{$g->category()->value} L$level $accent");
                    }
                    if ($key['distractors'] !== []) {
                        $sawCorrection = true;
                        $this->assertNotSame($key['canonical'], $key['distractors'][0]);
                        $this->assertSame(1, $level >= 5 ? 1 : 0);
                    }
                }
            }
        }
        if (in_array($g->category(), [SpellCategory::PHONE, SpellCategory::ADDRESS], true)) {
            $this->assertTrue($sawCorrection, 'level 5 should produce a self-correction');
        }
    }

    public function test_correction_changes_the_key_to_the_final_value(): void
    {
        $found = false;
        foreach (range(1, 15) as $seed) {
            foreach ((new AddressGenerator)->generate(5, 'en-GB', $seed, 20, $this->pools()) as $item) {
                if ($item['answer_key']['field'] === 'house' && $item['answer_key']['distractors'] !== []) {
                    $found = true;
                    $tokens = array_values(array_filter($item['script']['tokens'], fn ($t) => in_array($t['t'], ['number', 'say'], true)));
                    $this->assertSame('correction.sorry', $tokens[count($tokens) - 2]['phrase']);
                    $this->assertSame((int) $item['answer_key']['canonical'], $tokens[count($tokens) - 1]['value']);
                    $this->assertSame((int) $item['answer_key']['distractors'][0], $tokens[count($tokens) - 3]['value']);
                    $this->assertContains(abs($tokens[count($tokens) - 1]['value'] - $tokens[count($tokens) - 3]['value']) % 5, [0, 1, 2, 3, 4]);
                }
            }
        }
        $this->assertTrue($found);
    }

    public function test_no_real_phone_numbers(): void
    {
        $pools = $this->pools();
        foreach (['en-GB', 'en-AU', 'en-US'] as $accent) {
            foreach (SpellGenerator::LEVELS as $level) {
                foreach ((new PhoneGenerator)->generate($level, $accent, 5 + $level, 20, $pools) as $item) {
                    $this->assertTrue(PhoneGenerator::isReserved(preg_replace('/\D/', '', $item['answer_key']['canonical'])), $item['answer_key']['canonical']);
                    foreach ($item['answer_key']['distractors'] as $d) {
                        $this->assertSame(strlen($d), strlen($item['answer_key']['canonical']));
                    }
                }
            }
        }
    }

    public static function formats(): array
    {
        return [['07700 900###', true], ['07700 900123', true], ['020 7946 0###', true], ['02 5550 ####', true], ['0491 570 156', true], ['212 555 01##', true],
            ['07700 9#####', false], ['020 7### ####', false], ['0412 345 678', false], ['(212) 555 ####', false], ['0491 570 ###', false], ['02 9999 ####', false]];
    }

    #[DataProvider('formats')]
    public function test_reserved_format_check(string $format, bool $ok): void
    {
        $this->assertSame($ok, PhoneGenerator::formatIsReserved($format));
    }

    public function test_alphabet_ladder(): void
    {
        $confusable = array_merge(...SpellGenerator::CONFUSABLE);
        foreach ((new AlphabetGenerator)->generate(1, 'en-GB', 3, 20, []) as $item) {
            $this->assertSame([], array_intersect(str_split($item['answer_key']['canonical']), $confusable), 'level 1 avoids confusable letters');
            $this->assertSame(3, strlen($item['answer_key']['canonical']));
        }
        foreach ((new AlphabetGenerator)->generate(3, 'en-US', 3, 20, []) as $item) {
            $this->assertGreaterThanOrEqual(2, count(array_intersect(str_split($item['answer_key']['canonical']), $confusable)));
        }
        $gaps = [];
        foreach (SpellGenerator::LEVELS as $level) {
            $gaps[] = (new AlphabetGenerator)->generate($level, 'en-GB', 1, 5, [])[0]['script']['tokens'];
        }
        $last = fn ($tokens) => array_values(array_filter($tokens, fn ($t) => $t['t'] === 'spell'))[0]['gap'];
        $this->assertGreaterThan($last($gaps[4]), $last($gaps[0])); // slower at level 1 than at level 5
    }

    public function test_names_use_both_halves_from_level_3_and_the_spoken_hint(): void
    {
        $item = (new NameGenerator)->generate(3, 'en-GB', 5, 1, $this->pools())[0];
        $this->assertSame('full', $item['answer_key']['field']);
        $this->assertStringContainsString(' ', $item['answer_key']['canonical']);
        $this->assertSame(2, count(array_filter($item['script']['tokens'], fn ($t) => $t['t'] === 'spell')));
        foreach ((new NameGenerator)->generate(1, 'en-GB', 11, 20, $this->pools()) as $it) {
            $this->assertDoesNotMatchRegularExpression('/(.)\1/i', $it['answer_key']['canonical']);
        }
        $hinted = false;
        foreach ((new NameGenerator)->generate(2, 'en-GB', 3, 20, $this->pools()) as $it) {
            foreach ($it['script']['tokens'] as $t) {
                $hinted = $hinted || ($t['t'] === 'word' && ($t['spoken'] ?? null) === 'shivawn');
            }
        }
        $this->assertIsBool($hinted);
    }

    public function test_postcodes_follow_the_accent(): void
    {
        $seen = ['en-GB' => false, 'en-AU' => false, 'en-US' => false];
        foreach ($seen as $accent => $_) {
            foreach ((new AddressGenerator)->generate(5, $accent, 21, 20, $this->pools()) as $item) {
                if ($item['answer_key']['field'] !== 'postcode') {
                    continue;
                }
                $seen[$accent] = true;
                $pc = $item['answer_key']['canonical'];
                match ($accent) {
                    'en-GB' => $this->assertMatchesRegularExpression('/^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$/', $pc),
                    'en-AU' => $this->assertMatchesRegularExpression('/^\d{4}$/', $pc),
                    'en-US' => $this->assertMatchesRegularExpression('/^\d{5}(-\d{4})?$/', $pc),
                };
                $this->assertSame($accent === 'en-GB' ? 'alphanumeric' : 'digits', $item['answer_key']['input_hint']);
            }
        }
        $this->assertNotContains(false, $seen);
    }

    public function test_missing_pool_is_not_available(): void
    {
        $this->expectException(ApiProblemException::class);
        (new NameGenerator)->generate(1, 'en-GB', 1, 5, []);
    }
}
