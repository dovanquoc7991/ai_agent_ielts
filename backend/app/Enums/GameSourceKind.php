<?php

namespace App\Enums;

enum GameSourceKind: string
{
    case DECK = 'DECK';
    case TOPIC = 'TOPIC';
    case MY_WORDS = 'MY_WORDS';
    /** The learner's own words that need review now. */
    case REVIEW = 'REVIEW';
}
