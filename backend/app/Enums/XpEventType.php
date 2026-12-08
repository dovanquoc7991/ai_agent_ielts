<?php

namespace App\Enums;

enum XpEventType: string
{
    case REVIEW = 'REVIEW';
    case GAME_ROUND = 'GAME_ROUND';
    case LAB_SESSION = 'LAB_SESSION';
    case DAILY_GOAL = 'DAILY_GOAL';
}
