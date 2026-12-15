<?php

namespace App\Services\Writing;

/** IELTS Writing criteria (rubric `exam.writing.rubric_version`); bands are half steps from 0 to 9. */
class WritingRubric
{
    /** `task_response` is Task Achievement for Task 1. */
    public const CRITERIA = ['task_response', 'coherence_cohesion', 'lexical_resource', 'grammatical_range'];

    public static function roundHalf(float $value): float
    {
        return max(0.0, min(9.0, round($value * 2) / 2));
    }

    /** Mean of the four criteria rounded to the nearest half band. @param array<string, float|int> $criteria */
    public static function overall(array $criteria): float
    {
        $sum = 0.0;
        foreach (self::CRITERIA as $key) {
            $sum += (float) $criteria[$key];
        }

        return self::roundHalf($sum / count(self::CRITERIA));
    }
}
