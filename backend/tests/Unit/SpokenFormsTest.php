<?php

namespace Tests\Unit;

use App\Services\Spelling\SpokenForms;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Table tests of the spoken-form rules (architecture 3.4): the only place that knows how a script sounds. */
class SpokenFormsTest extends TestCase
{
    private function texts(array $utterances): array
    {
        return array_column($utterances, 'text');
    }

    public static function letters(): array
    {
        return [['A', 'en-GB', 'ay'], ['B', 'en-GB', 'bee'], ['G', 'en-AU', 'jee'], ['J', 'en-US', 'jay'], ['W', 'en-GB', 'double you'],
            ['Z', 'en-GB', 'zed'], ['Z', 'en-AU', 'zed'], ['Z', 'en-US', 'zee'], ['z', 'en-US', 'zee'], ['I', 'en-GB', 'eye']];
    }

    #[DataProvider('letters')]
    public function test_letter_names_by_accent(string $letter, string $accent, string $spoken): void
    {
        $this->assertSame($spoken, SpokenForms::letter($letter, $accent));
    }

    public static function digitRuns(): array
    {
        return [
            'uk double' => ['07700900123', [11], 'oh', true, 'en-GB', ['oh', 'double seven', 'double oh', 'nine', 'double oh', 'one', 'two', 'three']],
            'uk triple' => ['5550', [4], 'oh', true, 'en-GB', ['triple five', 'oh']],
            'uk four = two doubles' => ['7777', [4], 'oh', true, 'en-GB', ['double seven', 'double seven']],
            'multiples off' => ['77', [2], 'oh', false, 'en-GB', ['seven', 'seven']],
            'us repeats' => ['7705', [4], 'zero', true, 'en-US', ['seven', 'seven', 'zero', 'five']],
            'au zero' => ['0412', [4], 'zero', true, 'en-AU', ['zero', 'four', 'one', 'two']],
            'double zero' => ['1005', [4], 'oh', true, 'en-GB', ['one', 'double oh', 'five']],
        ];
    }

    #[DataProvider('digitRuns')]
    public function test_digit_reading(string $value, array $groups, string $zero, bool $multiples, string $accent, array $expected): void
    {
        $this->assertSame($expected, $this->texts(SpokenForms::digits($value, $groups, $zero, $multiples, $accent, 400)));
    }

    public function test_group_gap_is_longer_than_digit_gap(): void
    {
        $u = SpokenForms::digits('123456', [3, 3], 'oh', false, 'en-GB', 400);
        $this->assertSame(400, $u[0]['pause_ms']);
        $this->assertSame((int) round(400 * config('vocabulary.lab.group_gap_factor')), $u[2]['pause_ms']);
        $this->assertSame($u[2]['pause_ms'], $u[5]['pause_ms']);
    }

    public function test_spelling_uses_double_only_for_uk_and_au(): void
    {
        $this->assertSame(['aitch', 'ay', 'double el', 'oh'], $this->texts(SpokenForms::spell('HALLO', 'en-GB', true, 500)));
        $this->assertSame(['aitch', 'ay', 'double el', 'oh'], $this->texts(SpokenForms::spell('HALLO', 'en-AU', true, 500)));
        $this->assertSame(['aitch', 'ay', 'el', 'el', 'oh'], $this->texts(SpokenForms::spell('HALLO', 'en-US', true, 500)));
        $this->assertSame(['aitch', 'ay', 'el', 'el', 'oh'], $this->texts(SpokenForms::spell('HALLO', 'en-GB', false, 500)));
        $this->assertSame(['double ess'], $this->texts(SpokenForms::spell('SS', 'en-GB', true, 1)));
    }

    public static function numbers(): array
    {
        return [[7, 'seven'], [15, 'fifteen'], [50, 'fifty'], [13, 'thirteen'], [30, 'thirty'], [42, 'forty-two'], [100, 'one hundred'], [105, 'one hundred and five'], [190, 'one hundred and ninety']];
    }

    #[DataProvider('numbers')]
    public function test_cardinals(int $n, string $words): void
    {
        $this->assertSame($words, SpokenForms::cardinal($n));
    }

    public function test_zero_default_follows_the_accent(): void
    {
        $this->assertSame('oh', SpokenForms::defaultZero('en-GB'));
        $this->assertSame('zero', SpokenForms::defaultZero('en-AU'));
        $this->assertSame('zero', SpokenForms::defaultZero('en-US'));
    }

    public function test_script_becomes_utterances_with_pauses_merged(): void
    {
        $script = ['v' => 1, 'locale' => 'en-US', 'tokens' => [
            ['t' => 'say', 'phrase' => 'carrier.phone'], ['t' => 'pause', 'ms' => 100],
            ['t' => 'digits', 'value' => '705', 'groups' => [3], 'zero' => 'zero', 'multiples' => true, 'gap' => 300],
            ['t' => 'pause', 'ms' => 200], ['t' => 'say', 'phrase' => 'correction.sorry'], ['t' => 'number', 'value' => 50],
            ['t' => 'word', 'value' => 'Road', 'spoken' => 'rowd'], ['t' => 'unknown'],
        ]];
        $u = SpokenForms::utterances($script);
        $this->assertSame(['My number is', 'seven', 'zero', 'five', "sorry, that's", 'fifty', 'rowd'], array_column($u, 'text'));
        $this->assertSame(350, $u[0]['pause_ms']);
        $this->assertSame((int) round(300 * 2.5) + 200, $u[3]['pause_ms']);
        foreach ($u as $row) {
            $this->assertIsString($row['text']);
            $this->assertIsInt($row['pause_ms']);
        }
    }
}
