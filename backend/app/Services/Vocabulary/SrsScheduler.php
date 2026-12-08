<?php

namespace App\Services\Vocabulary;

use App\Enums\UserWordState;
use App\Enums\VocabRating;
use Carbon\CarbonImmutable;

/**
 * Leitner scheduler (VOCABULARY_ARCHITECTURE 2.2). Pure: no database, no clock. The caller passes the learner-local day.
 * A card snapshot is an array: box, reps, lapses, consecutive_correct, last_failed_on (Y-m-d|null), leech.
 * The result adds `state`, `due_on` (Y-m-d) and `interval` (days).
 */
class SrsScheduler
{
    public const MAX_BOX = 5;

    /** The learner's timezone for every "day" of the vocabulary track. */
    public static function timezone(): string
    {
        return (string) (config('vocabulary.timezone') ?: config('exam.quota_timezone', 'Asia/Ho_Chi_Minh'));
    }

    /**
     * @param  array{box: int, reps: int, lapses: int, consecutive_correct: int, last_failed_on: ?string, leech: bool}  $card
     * @return array{box: int, reps: int, lapses: int, consecutive_correct: int, last_failed_on: ?string, leech: bool, state: string, due_on: string, interval: int}
     */
    public function review(array $card, VocabRating $rating, CarbonImmutable $localDay): array
    {
        $dayKey = $localDay->toDateString();
        $box = (int) $card['box'];
        $lapses = (int) $card['lapses'];
        $correct = (int) $card['consecutive_correct'];
        $lastFailed = $card['last_failed_on'] ?? null;
        $leech = (bool) $card['leech'];

        switch ($rating) {
            case VocabRating::AGAIN:
                $newBox = 1;
                if ($lastFailed !== $dayKey) {
                    $lapses++;
                    // Flag once per failure episode: only a new lapse can set it (never auto-suspends).
                    if ($lapses >= (int) config('vocabulary.srs.leech_lapses', 5)) {
                        $leech = true;
                    }
                }
                $lastFailed = $dayKey;
                $correct = 0;
                break;
            case VocabRating::HARD:
                $newBox = max($box, 1);
                $correct = 0;
                break;
            case VocabRating::GOOD:
                $newBox = min($box + 1, self::MAX_BOX);
                $correct++;
                break;
            case VocabRating::EASY:
                $newBox = min($box + 2, self::MAX_BOX);
                $correct++;
                break;
        }

        if ($leech && $correct >= (int) config('vocabulary.srs.leech_clear_correct', 3)) {
            $leech = false;
        }

        $interval = $this->interval($newBox);

        return [
            'box' => $newBox,
            'reps' => (int) $card['reps'] + 1,
            'lapses' => $lapses,
            'consecutive_correct' => $correct,
            'last_failed_on' => $lastFailed,
            'leech' => $leech,
            'state' => $this->state($newBox, $correct)->value,
            'due_on' => $localDay->addDays($interval)->toDateString(),
            'interval' => $interval,
        ];
    }

    public function interval(int $box): int
    {
        $intervals = array_values((array) config('vocabulary.srs.intervals', [1, 2, 4, 8, 16]));

        return (int) $intervals[min(max($box, 1), count($intervals)) - 1];
    }

    public function state(int $box, int $consecutiveCorrect): UserWordState
    {
        return match (true) {
            $box <= 0 => UserWordState::NEW,
            $box <= 2 => UserWordState::LEARNING,
            $box === self::MAX_BOX && $consecutiveCorrect >= (int) config('vocabulary.srs.mastered_correct', 2) => UserWordState::MASTERED,
            default => UserWordState::REVIEWING,
        };
    }
}
