<?php

namespace App\Services\Games\Generators;

use App\Enums\GameDifficulty;
use App\Models\GameRound;
use App\Services\Games\SeededRandom;

/**
 * GAM-02: one board = `match_pairs` terms and their meanings in separate shuffled columns. The response lists, for each
 * left tile (by index), the chosen right tile. A board is correct only when every pair is right. Boards walk through the
 * shuffled words in a cycle, so a board never repeats a word; words with an identical meaning are used once.
 */
class MatchPairsGenerator extends RoundGenerator
{
    public function eligible(array $word): bool
    {
        return $word['meaning'] !== '';
    }

    public function rounds(array $words, array $fallback, SeededRandom $rng, GameDifficulty $difficulty, int $count): array
    {
        $pairs = max(2, (int) config('vocabulary.games.match_pairs', 6));
        $unique = [];
        foreach ($rng->shuffle($words) as $w) {
            $unique[mb_strtolower($w['meaning'])] ??= $w;
        }
        $pool = array_values($unique);
        if (count($pool) < $pairs) {
            return [];
        }

        $rounds = [];
        for ($r = 0; $r < $count; $r++) {
            $board = [];
            for ($i = 0; $i < $pairs; $i++) {
                $board[] = $pool[($r * $pairs + $i) % count($pool)];
            }
            $left = $rng->shuffle($board);
            $right = $rng->shuffle($board);
            $mapping = [];
            foreach ($left as $i => $w) {
                $mapping[$i] = array_search($w['key'].'|'.$w['pos'], array_map(fn ($x) => $x['key'].'|'.$x['pos'], $right), true);
            }
            $rounds[] = ['word' => null, 'payload' => [
                'public' => ['kind' => 'MATCH', 'left' => array_column($left, 'term'), 'right' => array_column($right, 'meaning')],
                'key' => [
                    'mapping' => $mapping, 'explanation' => null,
                    'pairs' => array_map(fn ($w) => ['uw' => $w['uw'], 'w' => $w['w'], 'term' => $w['term'], 'meaning' => $w['meaning']], $left),
                ],
            ]];
        }

        return $rounds;
    }

    public function evaluate(array $key, mixed $value): ?array
    {
        $n = count($key['mapping']);
        if (! is_array($value) || ! array_is_list($value) || count($value) !== $n) {
            return null;
        }
        $ok = 0;
        foreach ($value as $i => $choice) {
            if (! is_int($choice) || $choice < 0 || $choice >= $n) {
                return null;
            }
            $ok += $choice === $key['mapping'][$i] ? 1 : 0;
        }

        return ['correct' => $ok === $n, 'pairs_correct' => $ok];
    }

    public function reveal(array $key): array
    {
        return ['correct_answer' => ['pairs' => $key['mapping']], 'explanation' => null];
    }

    public function outcomes(GameRound $round): array
    {
        $value = $round->response['value'] ?? [];
        $out = [];
        foreach ($round->payload['key']['pairs'] as $i => $p) {
            $out[] = ['uw' => $p['uw'], 'w' => $p['w'], 'term' => $p['term'], 'correct' => ($value[$i] ?? null) === $round->payload['key']['mapping'][$i]];
        }

        return $out;
    }
}
