<?php

namespace Tests\Unit;

use App\Services\QuestionBank\AnswerNormalizer;
use App\Services\Spelling\SpellingAnswerChecker;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Table tests of the lab answer rules: all-or-nothing scoring, ignored characters, variants, diff and tags. */
class SpellingAnswerCheckerTest extends TestCase
{
    private function key(string $canonical, array $over = []): array
    {
        return $over + ['canonical' => $canonical, 'variants' => [], 'distractors' => [], 'ignore' => ['space'], 'digits_only' => false,
            'lenient_zero' => false, 'strict_groups' => false];
    }

    private function phone(array $over = []): array
    {
        return $this->key('07700 900123', $over + ['ignore' => ['space', 'hyphen', 'brackets'], 'digits_only' => true]);
    }

    public static function cases(): array
    {
        $letters = ['ignore' => ['space', 'hyphen', 'comma']];

        return [
            'exact' => [['canonical' => 'Thompson'], 'Thompson', true],
            'case' => [['canonical' => 'Thompson'], 'tHoMpSoN', true],
            'trim and edge dot' => [['canonical' => 'Thompson'], '  thompson. ', true],
            'inner spaces ignored in names' => [['canonical' => 'Hannah Clark'], 'hannahclark', true],
            'extra spaces' => [['canonical' => 'Hannah Clark'], 'Hannah   Clark', true],
            'typographic apostrophe' => [['canonical' => "O'Brien"], 'O’Brien', true],
            'apostrophe is not optional' => [['canonical' => "O'Brien"], 'OBrien', false],
            'apostrophe optional via variant' => [['canonical' => "O'Brien", 'variants' => ['OBrien']], 'OBrien', true],
            'hyphen variant' => [['canonical' => 'Smith-Jones', 'variants' => ['Smith Jones']], 'smith jones', true],
            'letters with separators' => [['canonical' => 'BDP'] + $letters, 'b, d, p', true],
            'letters with hyphens' => [['canonical' => 'BDP'] + $letters, 'B-D-P', true],
            'letters wrong' => [['canonical' => 'BDP'] + $letters, 'BTP', false],
            'wrong letter count' => [['canonical' => 'BDP'] + $letters, 'BD', false],
            'empty' => [['canonical' => 'BDP'] + $letters, '', false],
            'postcode without space' => [['canonical' => 'SW1A 2AA', 'ignore' => ['space', 'hyphen']], 'sw1a2aa', true],
            'zip plus four' => [['canonical' => '12345-6789', 'ignore' => ['space', 'hyphen'], 'digits_only' => true], '12345 6789', true],
            'house number' => [['canonical' => '15', 'digits_only' => true], '15', true],
            'house number spelled out is wrong' => [['canonical' => '15', 'digits_only' => true], 'fifteen', false],
        ];
    }

    #[DataProvider('cases')]
    public function test_scoring(array $key, string $given, bool $correct): void
    {
        $r = (new SpellingAnswerChecker)->check($this->key($key['canonical'], $key), $given);
        $this->assertSame($correct, $r['correct']);
        $this->assertSame($key['canonical'], $r['expected']);
        $this->assertSame($correct, collect($r['diff'])->every(fn ($o) => $o['op'] === 'match'));
        $this->assertSame($correct, $r['explanation'] === null);
    }

    public static function phones(): array
    {
        return [
            'digits' => ['07700900123', true], 'grouped' => ['07700 900 123', true], 'hyphens' => ['07700-900-123', true], 'brackets' => ['(07700) 900123', true],
            'letter o for zero' => ['O7700 900123', false], 'lowercase o' => ['o7700900123', false], 'words' => ['oh seven seven', false],
            'missing digit' => ['0770090012', false], 'extra digit' => ['077009001234', false],
        ];
    }

    #[DataProvider('phones')]
    public function test_phone_rules(string $given, bool $correct): void
    {
        $this->assertSame($correct, (new SpellingAnswerChecker)->check($this->phone(), $given)['correct']);
    }

    public function test_lenient_zero_accepts_the_letter_o_in_digit_fields_only(): void
    {
        $c = new SpellingAnswerChecker;
        $this->assertTrue($c->check($this->phone(['lenient_zero' => true]), 'o7700 9oo123')['correct']);
        $this->assertFalse($c->check($this->key('BOB', ['lenient_zero' => true]), 'B0B')['correct']);
        $r = $c->check($this->phone(), 'o7700 900123');
        $this->assertSame('letter_o_for_zero', $r['error_tags'][0]['tag']);
        $this->assertSame('Type the digit 0, not the letter O.', $r['explanation']);
    }

    public function test_wrong_grouping_only_when_the_key_is_strict(): void
    {
        $c = new SpellingAnswerChecker;
        $this->assertTrue($c->check($this->phone(), '0770 0900123')['correct']);
        $strict = $this->phone(['strict_groups' => true]);
        $this->assertTrue($c->check($strict, '07700 900123')['correct']);
        $r = $c->check($strict, '0770 0900123');
        $this->assertFalse($r['correct']);
        $this->assertSame([['tag' => 'wrong_grouping']], $r['error_tags']);
        $this->assertSame([['kind' => 'STRUCTURE', 'expected' => 'grouping', 'actual' => null]], $c->confusions($r['diff'], $r['error_tags']));
    }

    public function test_diff_alignment_and_positions(): void
    {
        $c = new SpellingAnswerChecker;
        $ops = fn (string $e, string $a) => array_map(fn ($o) => $o['op'], $c->diff($e, $a));
        $this->assertSame(['match', 'sub', 'match'], $ops('bdp', 'btp'));
        $this->assertSame(['match', 'del', 'match'], $ops('bdp', 'bp'));
        $this->assertSame(['match', 'ins', 'match', 'match'], $ops('bdp', 'bxdp') === ['match', 'ins', 'match', 'match'] ? ['match', 'ins', 'match', 'match'] : []);
        $this->assertSame([], $c->diff('', ''));
        $d = $c->diff('bdp', 'btp');
        $this->assertSame(['op' => 'sub', 'expected' => 'D', 'actual' => 'T', 'pos' => 1], $d[1]);
        $this->assertSame(['op' => 'ins', 'expected' => null, 'actual' => 'X', 'pos' => 1], $c->diff('bdp', 'bxdp')[1]);
        $this->assertSame(['op' => 'del', 'expected' => 'P', 'actual' => null, 'pos' => 2], $c->diff('bdp', 'bd')[2]);
    }

    public function test_letter_swap_tag_explanation_and_confusion_rows(): void
    {
        $c = new SpellingAnswerChecker;
        $r = $c->check($this->key('BDP', ['ignore' => ['space']]), 'BTP');
        $this->assertSame([['tag' => 'letter_swap', 'expected' => 'D', 'actual' => 'T']], $r['error_tags']);
        $this->assertSame('Position 2: you typed T, the answer has D.', $r['explanation']);
        $this->assertSame([['kind' => 'LETTER', 'expected' => 'D', 'actual' => 'T']], $c->confusions($r['diff'], $r['error_tags']));
    }

    public function test_digit_swap_and_missing_character_rows(): void
    {
        $c = new SpellingAnswerChecker;
        $r = $c->check($this->key('1550', ['digits_only' => true]), '150');
        $this->assertFalse($r['correct']);
        $this->assertSame([['kind' => 'DIGIT', 'expected' => '5', 'actual' => null]], $c->confusions($r['diff'], $r['error_tags']));
        $r = $c->check($this->key('15', ['digits_only' => true]), '51');
        $tags = array_column($r['error_tags'], 'tag');
        $this->assertContains('transposed', $tags);
    }

    public function test_transposed_digits(): void
    {
        $c = new SpellingAnswerChecker;
        $r = $c->check($this->key('4172', ['digits_only' => true]), '4712');
        $this->assertSame([['tag' => 'transposed', 'at' => 2, 'chars' => '17']], $r['error_tags']);
        $this->assertStringContainsString('swapped', $r['explanation']);
        $this->assertSame([['kind' => 'STRUCTURE', 'expected' => 'order', 'actual' => null]], array_values(array_filter(
            $c->confusions($r['diff'], $r['error_tags']), fn ($x) => $x['kind'] === 'STRUCTURE')));
        $r = $c->check($this->key('4172', ['digits_only' => true]), '4182');
        $this->assertSame('digit_swap', $r['error_tags'][0]['tag']);
    }

    public function test_missing_double_letter(): void
    {
        $r = (new SpellingAnswerChecker)->check($this->key('Hannah'), 'Hanah');
        $this->assertSame([['tag' => 'missing_double', 'letter' => 'N']], $r['error_tags']);
        $this->assertSame('A doubled letter is missing: the answer has NN.', $r['explanation']);
        $this->assertSame([], (new SpellingAnswerChecker)->check($this->key('Hannah'), 'Hannah')['error_tags']);
    }

    public function test_distractor_taken_from_a_self_correction(): void
    {
        $key = $this->key('50', ['digits_only' => true, 'distractors' => ['15']]);
        $r = (new SpellingAnswerChecker)->check($key, '15');
        $this->assertFalse($r['correct']);
        $this->assertSame('distractor_taken', $r['error_tags'][0]['tag']);
        $this->assertStringContainsString('corrected', $r['explanation']);
    }

    public function test_letters_in_digit_field(): void
    {
        $r = (new SpellingAnswerChecker)->check($this->key('15', ['digits_only' => true]), 'ab');
        $this->assertSame('letter_in_digit_field', $r['error_tags'][0]['tag']);
    }

    public function test_fold_does_not_change_exam_normalizer(): void
    {
        $this->assertSame('thompson', AnswerNormalizer::normalize(' Thompson. '));
        $this->assertSame('hannah  clark' === 'x' ? '' : 'hannah clark', AnswerNormalizer::normalize('Hannah   Clark'));
    }
}
