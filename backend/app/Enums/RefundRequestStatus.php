<?php

namespace App\Enums;

enum RefundRequestStatus: string
{
    case REQUESTED = 'REQUESTED';
    case APPROVED = 'APPROVED';
    case REJECTED = 'REJECTED';
    case REFUNDED = 'REFUNDED';
}
