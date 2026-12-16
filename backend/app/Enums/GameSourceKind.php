<?php

namespace App\Enums;

enum GameSourceKind: string
{
    case DECK = 'DECK';
    case TOPIC = 'TOPIC';
    case MY_WORDS = 'MY_WORDS';
    /** The learner's own words that need review now. */
    case REVIEW = 'REVIEW';
    /** Words the learner got wrong: latest review AGAIN, or a wrong game round (heart restoration, HRT-02). */
    case MISTAKES = 'MISTAKES';
}
