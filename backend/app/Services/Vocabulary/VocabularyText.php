<?php

namespace App\Services\Vocabulary;

use App\Services\QuestionBank\AnswerNormalizer;

/**
 * Text helpers shared by the vocabulary services. The duplicate key reuses AnswerNormalizer (NFC, trim, collapsed
 * whitespace, lower case, boundary punctuation stripped) so there is one normaliser in the code base.
 */
class VocabularyText
{
    /** Characters that make a spreadsheet read a cell as a formula (CSV injection). */
    private const FORMULA_START = ['=', '+', '-', '@', "\t", "\r"];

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

    /** CSV export: a cell that could start a formula gets a leading apostrophe. */
    public static function exportCell(?string $value): string
    {
        $value = (string) $value;

        return $value !== '' && in_array($value[0], self::FORMULA_START, true) ? "'".$value : $value;
    }

    /**
     * CSV import: text is stored verbatim (the app is not a spreadsheet; export escapes it). Only the apostrophe
     * that export puts in front of a formula character is undone.
     */
    public static function importCell(?string $value): string
    {
        $value = self::clean($value);
        if (strlen($value) > 1 && $value[0] === "'" && in_array($value[1], self::FORMULA_START, true)) {
            $value = substr($value, 1);
        }

        return $value;
    }
}
