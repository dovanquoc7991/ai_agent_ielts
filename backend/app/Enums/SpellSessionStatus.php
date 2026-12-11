<?php

namespace App\Enums;

enum SpellSessionStatus: string
{
    case ACTIVE = 'ACTIVE';
    case SUBMITTED = 'SUBMITTED';
    case EXPIRED = 'EXPIRED';
}
