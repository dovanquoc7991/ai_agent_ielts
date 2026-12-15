<?php

namespace App\Support;

/** The single Writing word-count rule: the number of whitespace-separated tokens (Unicode whitespace). */
class WordCount
{
    public static function of(?string $text): int
    {
        if ($text === null) {
            return 0;
        }
        $words = preg_split('/\s+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY);

        return $words === false ? 0 : count($words);
    }
}
