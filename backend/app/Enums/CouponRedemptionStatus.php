<?php

namespace App\Enums;

enum CouponRedemptionStatus: string
{
    case APPLIED = 'APPLIED';
    case RELEASED = 'RELEASED';
}
