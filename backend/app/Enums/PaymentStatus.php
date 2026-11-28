<?php

namespace App\Enums;

enum PaymentStatus: string
{
    case PENDING = 'PENDING';
    case PAID = 'PAID';
    case FAILED = 'FAILED';
    case CANCELLED = 'CANCELLED';
    case REFUNDED = 'REFUNDED';

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, match ($this) {
            self::PENDING => [self::PAID, self::FAILED, self::CANCELLED],
            self::FAILED => [self::PENDING, self::PAID],
            self::PAID => [self::REFUNDED],
            self::CANCELLED, self::REFUNDED => [],
        }, true);
    }
}
