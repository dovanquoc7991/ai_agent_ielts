<?php

namespace App\Enums;

enum PackageType: string
{
    case TEST_QUANTITY = 'TEST_QUANTITY';
    case MONTHLY = 'MONTHLY';
    case YEARLY = 'YEARLY';
    case HYBRID = 'HYBRID';
}
