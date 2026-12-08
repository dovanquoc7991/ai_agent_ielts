<?php

namespace App\Services\Games\Generators;

use App\Enums\GameDifficulty;
use App\Services\Games\SeededRandom;
use App\Services\Vocabulary\VocabularyText;

/**
 * GAM-04: type the word from its meaning. The answer is compared by the shared normalised key (case, spacing and edge
 * punctuation ignored); there is no typo tolerance because the spec does not define one. The meaning hides the headword.
 * EASY adds a hint (first letter and length).
 */
class TypeWordGenerator extends RoundGenerator
{
    public function eligible(array $word): bool
    {
        return $word['meaning'] !== '' && $word['key'] !== '';
    }

    public function rounds(array $words, array $fallback, SeededRandom $rng, GameDifficulty $difficulty, int $count): array
    {
        $rounds = [];
        foreach (array_slice($rng->shuffle($words), 0, $count) as $word) {
            $rounds[] = ['word' => $word, 'payload' => [
                'public' => [
                    'kind' => 'TYPE', 'prompt' => self::mask($word['meaning'], $word['term']), 'pos' => $word['pos'] ?: null,
                    'hint' => $difficulty === GameDifficulty::EASY ? ['first_letter' => mb_substr($word['term'], 0, 1), 'length' => mb_strlen($word['term'])] : null,
                ],
                'key' => ['accepted' => [$word['key']], 'text' => $word['term'], 'term' => $word['term'], 'explanation' => self::example($word)],
            ]];
        }

        return $rounds;
    }

    public function evaluate(array $key, mixed $value): ?array
    {
        if (! is_string($value) || mb_strlen($value) > 120) {
            return null;
        }

        return ['correct' => in_array(VocabularyText::key($value), $key['accepted'], true) && VocabularyText::key($value) !== '', 'pairs_correct' => null];
    }

    public function reveal(array $key): array
    {
        return ['correct_answer' => ['text' => $key['text']], 'explanation' => $key['explanation'] ?? null];
    }
}
