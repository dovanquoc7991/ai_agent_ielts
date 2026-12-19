<?php

namespace App\Services\Speaking;

use App\Services\Writing\WritingRubric;

/** IELTS Speaking criteria (rubric `exam.speaking.rubric_version`); bands are half steps from 0 to 9. */
class SpeakingRubric
{
    public const CRITERIA = ['fluency_coherence', 'lexical_resource', 'grammatical_range', 'pronunciation'];

    /** Mean of the four criteria rounded to the nearest half band. @param array<string, float|int> $criteria */
    public static function overall(array $criteria): float
    {
        $sum = 0.0;
        foreach (self::CRITERIA as $key) {
            $sum += (float) $criteria[$key];
        }

        return WritingRubric::roundHalf($sum / count(self::CRITERIA));
    }
}
