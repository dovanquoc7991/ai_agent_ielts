<?php

namespace App\Enums;

enum ScoringMode: string
{
    case ORDERED = 'ORDERED';
    case UNORDERED_SET = 'UNORDERED_SET';
}
