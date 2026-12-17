<?php

namespace Tests\Unit;

use App\Enums\GameDifficulty;
use App\Models\GameRound;
use App\Services\Games\Generators\ClozeGenerator;
use App\Services\Games\Generators\MatchPairsGenerator;
use App\Services\Games\Generators\MultipleChoiceGenerator;
use App\Services\Games\Generators\RoundGenerator;
use App\Services\Games\Generators\TypeWordGenerator;
use App\Services\Games\SeededRandom;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Round generators are pure: same seed, same rounds; the public part never carries the key. */
class GameGeneratorsTest extends TestCase
{
    /** @return list<array<string, mixed>> */
    private function words(int $n = 12): array
    {
        $out = [];
        for ($i = 1; $i <= $n; $i++) {
            $term = 'lexeme'.chr(96 + $i);
            $out[] = ['uw' => $i, 'w' => null, 'term' => $term, 'key' => $term, 'pos' => $i % 2 ? 'noun' : 'verb', 'meaning' => "Meaning number $i of the sample.",
                'examples' => ["We often use the $term in a sample sentence."], 'topics' => [$i % 3]];
        }

        return $out;
    }

    private function generate(RoundGenerator $g, int $seed, int $count = 8, GameDifficulty $d = GameDifficulty::NORMAL): array
    {
        return $g->rounds($this->words(), [], new SeededRandom($seed), $d, $count);
    }

    public static function choiceGenerators(): array
    {
        return [[new MultipleChoiceGenerator], [new ClozeGenerator]];
    }

    public function test_seeded_random_is_deterministic(): void
    {
        $a = (new SeededRandom(42))->shuffle(range(1, 20));
        $this->assertSame($a, (new SeededRandom(42))->shuffle(range(1, 20)));
        $this->assertNotSame($a, (new SeededRandom(43))->shuffle(range(1, 20)));
        $this->assertEqualsCanonicalizing(range(1, 20), $a);
    }

    #[DataProvider('choiceGenerators')]
    public function test_choice_rounds(RoundGenerator $g): void
    {
        $rounds = $this->generate($g, 7);
        $this->assertSame($rounds, $this->generate($g, 7), 'deterministic by seed');
        $this->assertNotSame($rounds, $this->generate($g, 8));
        $this->assertCount(8, $rounds);
        $this->assertCount(8, array_unique(array_map(fn ($r) => $r['word']['key'], $rounds)), 'no word twice');
        foreach ($rounds as $r) {
            $opts = $r['payload']['public']['options'];
            $key = $r['payload']['key'];
            $this->assertCount(4, $opts);
            $this->assertCount(4, array_unique($opts), 'distractors differ');
            $this->assertSame($key['text'], $opts[$key['answer']], 'the answer is among the options');
            $this->assertArrayNotHasKey('answer', $r['payload']['public']);
            $this->assertArrayNotHasKey('key', $r['payload']['public']);
            $this->assertStringNotContainsString('"answer"', json_encode($r['payload']['public']));
        }
    }

    public function test_multiple_choice_directions(): void
    {
        $g = new MultipleChoiceGenerator;
        $easy = array_unique(array_map(fn ($r) => $r['payload']['public']['direction'], $this->generate($g, 3, 12, GameDifficulty::EASY)));
        $this->assertSame(['WORD_TO_MEANING'], array_values($easy));
        $normal = array_unique(array_map(fn ($r) => $r['payload']['public']['direction'], $this->generate($g, 3, 12)));
        $this->assertCount(2, $normal);
    }

    public function test_distractors_prefer_same_pos_and_topic(): void
    {
        $words = $this->words(4);
        $words[0]['topics'] = [9];
        $words[2]['topics'] = [9]; // same pos (noun) and topic as word 1
        $g = new MultipleChoiceGenerator;
        foreach ([1, 2, 3, 4, 5] as $seed) {
            foreach ($g->rounds($words, [], new SeededRandom($seed), GameDifficulty::EASY, 4) as $r) {
                if ($r['word']['key'] === $words[0]['term']) {
                    $this->assertContains($words[2]['meaning'], $r['payload']['public']['options']);
                }
            }
        }
    }

    public function test_multiple_choice_skips_a_word_without_enough_distractors_and_uses_the_fallback(): void
    {
        $g = new MultipleChoiceGenerator;
        $few = array_slice($this->words(), 0, 3);
        $this->assertSame([], $g->rounds($few, [], new SeededRandom(1), GameDifficulty::EASY, 3));
        $extra = array_slice($this->words(8), 5, 3);
        $this->assertCount(3, $g->rounds($few, $extra, new SeededRandom(1), GameDifficulty::EASY, 3));
    }

    public function test_cloze_blanks_every_occurrence_and_skips_words_without_a_usable_example(): void
    {
        $g = new ClozeGenerator;
        $w = $this->words(1)[0];
        $w['examples'] = ['Lexemea is rare; a lexemea appears. Lexemeab is different.'];
        $this->assertTrue($g->eligible($w));
        $r = $g->rounds([$w, ...array_slice($this->words(), 1, 5)], [], new SeededRandom(5), GameDifficulty::NORMAL, 6);
        $mine = array_values(array_filter($r, fn ($x) => $x['word']['term'] === 'lexemea'))[0];
        $this->assertSame('_____ is rare; a _____ appears. Lexemeab is different.', $mine['payload']['public']['prompt']);
        $this->assertSame($w['examples'][0], $mine['payload']['key']['explanation']);

        // With several examples only those with the word are used, not always the same one.
        $w['examples'] = ['Nothing relevant here.', 'One lexemea.', 'Two lexemea.'];
        $prompts = array_map(fn (int $seed) => $g->rounds([$w, ...array_slice($this->words(), 1, 5)], [], new SeededRandom($seed), GameDifficulty::NORMAL, 6), range(1, 12));
        $prompts = collect($prompts)->flatten(1)->filter(fn ($x) => $x['word']['term'] === 'lexemea')->pluck('payload.public.prompt')->unique()->sort()->values()->all();
        $this->assertSame(['One _____.', 'Two _____.'], $prompts);

        $w['examples'] = ['Nothing relevant here.'];
        $this->assertFalse($g->eligible($w));
        $w['examples'] = [];
        $this->assertFalse($g->eligible($w));
    }

    public function test_type_word(): void
    {
        $g = new TypeWordGenerator;
        $words = $this->words(6);
        $words[0]['meaning'] = 'The lexemea means something.';
        $rounds = $g->rounds($words, [], new SeededRandom(2), GameDifficulty::EASY, 6);
        $this->assertSame($rounds, $g->rounds($words, [], new SeededRandom(2), GameDifficulty::EASY, 6));
        $this->assertCount(6, $rounds);
        $mine = array_values(array_filter($rounds, fn ($x) => $x['word']['term'] === 'lexemea'))[0];
        $this->assertSame('The _____ means something.', $mine['payload']['public']['prompt'], 'the headword is masked');
        $this->assertSame(['first_letter' => 'l', 'length' => 7], $mine['payload']['public']['hint']);
        $this->assertStringNotContainsString('accepted', json_encode($mine['payload']['public']));
        $this->assertNull($g->rounds($words, [], new SeededRandom(2), GameDifficulty::NORMAL, 1)[0]['payload']['public']['hint']);

        $key = $mine['payload']['key'];
        $this->assertTrue($g->evaluate($key, ' LexemeA. ')['correct'], 'normalised comparison');
        $this->assertFalse($g->evaluate($key, 'lexemeb')['correct']);
        $this->assertFalse($g->evaluate($key, '')['correct']);
        $this->assertNull($g->evaluate($key, 5));
        $this->assertNull($g->evaluate($key, str_repeat('a', 121)));
    }

    public function test_match_pairs(): void
    {
        $g = new MatchPairsGenerator;
        $rounds = $this->generate($g, 11, 2);
        $this->assertSame($rounds, $this->generate($g, 11, 2));
        $this->assertCount(2, $rounds);
        foreach ($rounds as $r) {
            $pub = $r['payload']['public'];
            $key = $r['payload']['key'];
            $this->assertCount(6, $pub['left']);
            $this->assertCount(6, array_unique($pub['left']));
            $this->assertCount(6, array_unique($pub['right']));
            $this->assertNull($r['word']);
            $this->assertStringNotContainsString('mapping', json_encode($pub));
            foreach ($key['pairs'] as $i => $p) { // left tile i belongs to right tile mapping[i]
                $this->assertSame($p['meaning'], $pub['right'][$key['mapping'][$i]]);
                $this->assertSame($p['term'], $pub['left'][$i]);
            }
            $this->assertSame(['correct' => true, 'pairs_correct' => 6], $g->evaluate($key, $key['mapping']));
            $wrong = $key['mapping'];
            [$wrong[0], $wrong[1]] = [$wrong[1], $wrong[0]];
            $this->assertSame(['correct' => false, 'pairs_correct' => 4], $g->evaluate($key, $wrong));
            $this->assertNull($g->evaluate($key, [0, 1]));
            $this->assertNull($g->evaluate($key, [0, 1, 2, 3, 4, 9]));
        }
        $this->assertSame([], $g->rounds(array_slice($this->words(), 0, 5), [], new SeededRandom(1), GameDifficulty::NORMAL, 1), 'fewer than 6 words');

        $map = $rounds[0]['payload']['key']['mapping'];
        [$map[0], $map[1]] = [$map[1], $map[0]];
        $round = new GameRound(['payload' => $rounds[0]['payload'], 'response' => ['value' => $map], 'is_correct' => false]);
        $outcomes = $g->outcomes($round);
        $this->assertCount(6, $outcomes);
        $this->assertSame(4, count(array_filter($outcomes, fn ($o) => $o['correct'])));
    }

    public function test_choice_evaluate_rejects_malformed_responses(): void
    {
        $g = new MultipleChoiceGenerator;
        $key = ['answer' => 2, 'text' => 'x'];
        $this->assertSame(['correct' => true, 'pairs_correct' => null], $g->evaluate($key, 2));
        $this->assertFalse($g->evaluate($key, 1)['correct']);
        foreach ([4, -1, '2', null, [2]] as $bad) {
            $this->assertNull($g->evaluate($key, $bad));
        }
    }
}
