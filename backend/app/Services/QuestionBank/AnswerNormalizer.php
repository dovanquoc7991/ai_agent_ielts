<?php

namespace App\Services\QuestionBank;

/**
 * Normalization of accepted answers (SCORING_AND_ANALYTICS section 4, assumption pending content-owner
 * confirmation): Unicode NFC, trim, collapse internal whitespace, lower case, strip leading and trailing
 * punctuation. No fuzzy matching and no automatic number-word conversion: variants are authored as answer rows.
 */
class AnswerNormalizer
{
    public static function normalize(string $value): string
    {
        if (class_exists(\Normalizer::class)) {
            $value = \Normalizer::normalize($value, \Normalizer::FORM_C) ?: $value;
        }
        $value = preg_replace('/\s+/u', ' ', trim($value)) ?? $value;
        $value = mb_strtolower($value);
        $value = preg_replace('/^[\p{P}\s]+|[\p{P}\s]+$/u', '', $value) ?? $value;

        return $value;
    }

    public static function wordCount(string $value): int
    {
        return count(preg_split('/\s+/u', trim($value), -1, PREG_SPLIT_NO_EMPTY) ?: []);
    }
}
