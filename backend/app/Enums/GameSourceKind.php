<?php

namespace App\Enums;

enum GameSourceKind: string
{
    case DECK = 'DECK';
    case TOPIC = 'TOPIC';
    case MY_WORDS = 'MY_WORDS';
}
