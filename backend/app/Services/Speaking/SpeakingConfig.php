<?php

namespace App\Services\Speaking;

use App\Enums\ExamMode;
use App\Enums\QuestionType;
use App\Models\Question;

/** Resolved Speaking timers and limits: question payload first, then `exam.speaking`, then `exam.recordings`. */
class SpeakingConfig
{
    public static function part(QuestionType $type): int
    {
        return match ($type) {
            QuestionType::SPEAKING_PART_1 => 1,
            QuestionType::SPEAKING_PART_2 => 2,
            default => 3,
        };
    }

    /** @return array{part: int, prep_seconds: int, response_seconds: int, max_duration_ms: int} */
    public static function timing(Question $question, QuestionType $type): array
    {
        $part = self::part($type);
        $defaults = (array) config("exam.speaking.parts.$part", []);
        $response = (int) ($question->payload['response_seconds'] ?? $defaults['response_seconds'] ?? 60);

        return [
            'part' => $part,
            'prep_seconds' => (int) ($question->payload['prep_seconds'] ?? $defaults['prep_seconds'] ?? 0),
            'response_seconds' => $response,
            'max_duration_ms' => min((int) config('exam.recordings.max_duration_ms'), $response * 1000 + (int) config('exam.recordings.duration_tolerance_ms')),
        ];
    }

    /** @return array{max_takes: int, playback_allowed: bool, pausable: bool} */
    public static function mode(ExamMode $mode): array
    {
        $m = (array) config("exam.speaking.modes.{$mode->value}", []);

        return [
            'max_takes' => max(1, (int) ($m['max_takes'] ?? 1)),
            'playback_allowed' => (bool) ($m['playback_allowed'] ?? false),
            'pausable' => (bool) ($m['pausable'] ?? false),
        ];
    }
}
