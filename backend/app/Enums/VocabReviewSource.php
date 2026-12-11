<?php

namespace App\Enums;

enum VocabReviewSource: string
{
    case SRS = 'SRS';
    case GAME = 'GAME';
    case PRACTICE = 'PRACTICE';
    case LESSON_TEST = 'LESSON_TEST';
}
