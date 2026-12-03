<?php

namespace App\Enums;

enum ScoringScope: string
{
    case SECTION = 'SECTION';
    case SKILL = 'SKILL';
    case OVERALL = 'OVERALL';
}
