<?php

namespace App\Enums;

enum EntitlementKind: string
{
    case TEST_CREDITS = 'TEST_CREDITS';
    case TIME_ACCESS = 'TIME_ACCESS';
    case HYBRID = 'HYBRID';
}
