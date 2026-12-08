<?php

namespace App\Services\Games\Generators;

use App\Enums\GameDifficulty;
use App\Models\GameRound;
use App\Services\Games\SeededRandom;
use App\Services\Vocabulary\VocabularyText;

/**
 * One generator per game type (four real implementations share this contract, so an abstract class is justified).
 * Rounds are pure functions of (words, seed): no database, no clock. A round payload is `['public' => ..., 'key' => ...]`:
 * only `public` is ever sent before the round is answered; `key` stays server side.
 *
 * Game word (array): uw ?int (user_words.id), w ?int (vocab_words.id), term, key (normalised term), pos, meaning,
 * examples list<string>, topics list<int>.
 */
abstract class RoundGenerator
{
    abstract public function eligible(array $word): bool;

    /**
     * @param  array<int, array<string, mixed>>  $words  eligible source words
     * @param  array<int, array<string, mixed>>  $fallback  extra bank words, only used as distractors
     * @return list<array{word: ?array<string, mixed>, payload: array{public: array<string, mixed>, key: array<string, mixed>}}>
     */
    abstract public function rounds(array $words, array $fallback, SeededRandom $rng, GameDifficulty $difficulty, int $count): array;

    /** Scores a response. Null = malformed response (422). @return array{correct: bool, pairs_correct: ?int}|null */
    abstract public function evaluate(array $key, mixed $value): ?array;

    /** What the learner may see once the round is answered. @return array{correct_answer: array<string, mixed>, explanation: ?string} */
    abstract public function reveal(array $key): array;

    /**
     * Per word results of an answered round (counters and missed words).
     *
     * @return list<array{uw: ?int, w: ?int, term: string, correct: bool}>
     */
    public function outcomes(GameRound $round): array
    {
        return [['uw' => $round->user_word_id, 'w' => $round->word_id, 'term' => (string) ($round->payload['key']['term'] ?? ''), 'correct' => (bool) $round->is_correct]];
    }

    protected function sameWord(array $a, array $b): bool
    {
        return $a['key'] === $b['key'] && $a['pos'] === $b['pos'];
    }

    /**
     * Distinct option texts for wrong answers, best first: same part of speech and shared topic, then same part of speech,
     * then shared topic; ties broken by the seed. The source words are used first, the bank fallback only to fill up.
     *
     * @param  callable(array<string, mixed>): string  $text
     * @return list<string>
     */
    protected function distractors(array $word, array $pool, array $fallback, int $n, SeededRandom $rng, callable $text): array
    {
        $correct = mb_strtolower($text($word));
        $picked = [];
        $seen = [$correct => true];
        foreach ([$pool, $fallback] as $candidates) {
            $shuffled = $rng->shuffle(array_values(array_filter($candidates, fn ($c) => ! $this->sameWord($word, $c))));
            $scored = [];
            foreach ($shuffled as $i => $c) {
                $scored[] = [(($c['pos'] === $word['pos'] && $word['pos'] !== '') ? 2 : 0) + (array_intersect($c['topics'], $word['topics']) ? 1 : 0), $i, $c];
            }
            usort($scored, fn ($a, $b) => [$b[0], $a[1]] <=> [$a[0], $b[1]]);
            foreach ($scored as [, , $c]) {
                $t = $text($c);
                $k = mb_strtolower($t);
                if ($t !== '' && ! isset($seen[$k])) {
                    $seen[$k] = true;
                    $picked[] = $t;
                    if (count($picked) === $n) {
                        return $picked;
                    }
                }
            }
        }

        return $picked;
    }

    /** Regex of the headword as a whole word (or phrase), case-insensitive. */
    protected static function termPattern(string $term): string
    {
        return '/(?<![\p{L}\p{N}])'.preg_quote(VocabularyText::clean($term), '/').'(?![\p{L}\p{N}])/iu';
    }

    /** Hides every occurrence of the term in a text. */
    protected static function mask(string $text, string $term): string
    {
        return preg_replace(self::termPattern($term), '_____', $text) ?? $text;
    }

    protected static function example(array $word): ?string
    {
        return $word['examples'][0] ?? null;
    }
}
