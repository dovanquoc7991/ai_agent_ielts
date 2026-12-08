<?php

namespace App\Services\Games\Generators;

use App\Enums\GameDifficulty;
use App\Services\Games\SeededRandom;

/** GAM-01: word -> meaning and meaning -> word, `options` choices. EASY asks word -> meaning only; other levels mix both. */
class MultipleChoiceGenerator extends RoundGenerator
{
    public function eligible(array $word): bool
    {
        return $word['meaning'] !== '';
    }

    public function rounds(array $words, array $fallback, SeededRandom $rng, GameDifficulty $difficulty, int $count): array
    {
        $options = max(2, (int) config('vocabulary.games.options', 4));
        $rounds = [];
        foreach ($rng->shuffle($words) as $word) {
            if (count($rounds) === $count) {
                break;
            }
            $toWord = $difficulty !== GameDifficulty::EASY && $rng->int(2) === 1;
            $text = $toWord ? fn (array $w) => (string) $w['term'] : fn (array $w) => (string) $w['meaning'];
            $wrong = $this->distractors($word, $words, $fallback, $options - 1, $rng, $text);
            if (count($wrong) < $options - 1) {
                continue; // not enough distinct distractors for this word
            }
            $correct = $text($word);
            $choices = $rng->shuffle([$correct, ...$wrong]);
            $rounds[] = ['word' => $word, 'payload' => [
                'public' => [
                    'kind' => 'CHOICE', 'direction' => $toWord ? 'MEANING_TO_WORD' : 'WORD_TO_MEANING',
                    'prompt' => $toWord ? $word['meaning'] : $word['term'], 'pos' => $word['pos'] ?: null, 'options' => $choices,
                ],
                'key' => ['answer' => array_search($correct, $choices, true), 'text' => $correct, 'term' => $word['term'], 'explanation' => self::example($word)],
            ]];
        }

        return $rounds;
    }

    public function evaluate(array $key, mixed $value): ?array
    {
        $max = (int) config('vocabulary.games.options', 4);
        if (! is_int($value) || $value < 0 || $value >= $max) {
            return null;
        }

        return ['correct' => $value === $key['answer'], 'pairs_correct' => null];
    }

    public function reveal(array $key): array
    {
        return ['correct_answer' => ['index' => $key['answer'], 'text' => $key['text']], 'explanation' => $key['explanation'] ?? null];
    }
}
