<?php

namespace App\Enums;

enum GameType: string
{
    case MULTIPLE_CHOICE = 'MULTIPLE_CHOICE';
    case MATCH_PAIRS = 'MATCH_PAIRS';
    case TYPE_WORD = 'TYPE_WORD';
    case CLOZE = 'CLOZE';
}
