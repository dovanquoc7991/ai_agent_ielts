<?php

namespace App\Enums;

enum GameSessionStatus: string
{
    case ACTIVE = 'ACTIVE';
    case FINISHED = 'FINISHED';
    case ABANDONED = 'ABANDONED';
}
