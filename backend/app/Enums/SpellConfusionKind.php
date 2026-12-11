<?php

namespace App\Enums;

enum SpellConfusionKind: string
{
    case LETTER = 'LETTER';
    case DIGIT = 'DIGIT';
    case STRUCTURE = 'STRUCTURE';
}
