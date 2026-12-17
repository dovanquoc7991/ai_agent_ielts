<?php

namespace App\Services\Vocabulary;

use App\Services\QuestionBank\AnswerNormalizer;

/**
 * Text helpers shared by the vocabulary services. The duplicate key reuses AnswerNormalizer (NFC, trim, collapsed
 * whitespace, lower case, boundary punctuation stripped) so there is one normaliser in the code base.
 */
class VocabularyText
{
    /** Plain text: tags stripped, whitespace collapsed, trimmed. */
    public static function clean(?string $value): string
    {
        return trim(preg_replace('/\s+/u', ' ', strip_tags((string) $value)) ?? '');
    }

    /** `headword_key` / `term_key` (column length 120). */
    public static function key(string $value): string
    {
        return mb_substr(AnswerNormalizer::normalize($value), 0, 120);
    }

    /** Part of speech: lower case, '' when absent. */
    public static function pos(?string $value): string
    {
        return mb_strtolower(self::clean($value));
    }

    /** LIKE pattern for a search term; wildcard characters are removed, never interpreted. */
    public static function like(?string $term): ?string
    {
        $q = trim(str_replace(['%', '_', '\\'], '', self::clean($term)));

        return $q === '' ? null : '%'.$q.'%';
    }
}
