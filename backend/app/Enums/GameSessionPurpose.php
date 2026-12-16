<?php

namespace App\Enums;

enum GameSessionPurpose: string
{
    case NORMAL = 'NORMAL';
    /** Practice to restore a heart (HRT-01): never spends hearts and earns no XP, quest or badge progress. */
    case HEART_RESTORE = 'HEART_RESTORE';
}
