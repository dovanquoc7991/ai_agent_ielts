<?php

namespace App\Enums;

enum Module: string
{
    case ACADEMIC = 'ACADEMIC';
    case GENERAL_TRAINING = 'GENERAL_TRAINING';
    case BOTH = 'BOTH';

    /** Content tagged $content may be used in a set tagged $this (QUESTION_BANK_DESIGN section 8). */
    public function accepts(self $content): bool
    {
        return $content === self::BOTH || ($content === $this && $this !== self::BOTH);
    }
}
