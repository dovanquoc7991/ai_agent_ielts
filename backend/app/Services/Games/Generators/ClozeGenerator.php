<?php

namespace App\Services\Games\Generators;

use App\Enums\GameDifficulty;
use App\Services\Games\SeededRandom;

/**
 * GAM-05: fill the gap in an example sentence. Only words with an example that contains the headword as a whole word
 * are eligible (no inflection matching); every occurrence is blanked. Options are headwords.
 */
class ClozeGenerator extends MultipleChoiceGenerator
{
    public function eligible(array $word): bool
    {
        return $this->sentence($word) !== null;
    }

    public function rounds(array $words, array $fallback, SeededRandom $rng, GameDifficulty $difficulty, int $count): array
    {
        $options = max(2, (int) config('vocabulary.games.options', 4));
        $rounds = [];
        foreach ($rng->shuffle($words) as $word) {
            if (count($rounds) === $count) {
                break;
            }
            $sentence = $this->sentence($word);
            $wrong = $sentence === null ? [] : $this->distractors($word, $words, $fallback, $options - 1, $rng, fn (array $w) => (string) $w['term']);
            if (count($wrong) < $options - 1) {
                continue;
            }
            $choices = $rng->shuffle([$word['term'], ...$wrong]);
            $rounds[] = ['word' => $word, 'payload' => [
                'public' => ['kind' => 'CHOICE', 'direction' => 'CLOZE', 'prompt' => self::mask($sentence, $word['term']), 'pos' => $word['pos'] ?: null, 'options' => $choices],
                'key' => ['answer' => array_search($word['term'], $choices, true), 'text' => $word['term'], 'term' => $word['term'], 'explanation' => $sentence],
            ]];
        }

        return $rounds;
    }

    /** The first example that contains the headword. */
    private function sentence(array $word): ?string
    {
        foreach ($word['examples'] as $example) {
            if (preg_match(self::termPattern($word['term']), $example) === 1) {
                return $example;
            }
        }

        return null;
    }
}
