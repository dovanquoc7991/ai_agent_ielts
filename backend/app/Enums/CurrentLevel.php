<?php

namespace App\Enums;

/** Self-assessed current IELTS level (users.current_level). */
enum CurrentLevel: string
{
    case BEGINNER = 'beginner';
    case BAND_4_5 = 'band_4_5';
    case BAND_5_6 = 'band_5_6';
    case BAND_7_PLUS = 'band_7_plus';
}
