<?php

namespace App\Enums;

enum ScoringSource: string
{
    case AUTO = 'AUTO';
    case AI = 'AI';
    case EXAMINER = 'EXAMINER';
}
