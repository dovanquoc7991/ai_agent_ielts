<?php

namespace App\Enums;

enum XpEventType: string
{
    case REVIEW = 'REVIEW';
    case GAME_ROUND = 'GAME_ROUND';
    case LAB_SESSION = 'LAB_SESSION';
    case DAILY_GOAL = 'DAILY_GOAL';
    case QUEST = 'QUEST'; // bonus for a completed quest, on top of the activity's own XP
    case EXAM = 'EXAM'; // a submitted exam attempt
    case STREAK = 'STREAK'; // once per streak milestone
}
