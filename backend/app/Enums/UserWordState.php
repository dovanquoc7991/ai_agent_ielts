<?php

namespace App\Enums;

enum UserWordState: string
{
    case NEW = 'NEW';
    case LEARNING = 'LEARNING';
    case REVIEWING = 'REVIEWING';
    case MASTERED = 'MASTERED';
}
