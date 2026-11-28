<?php

namespace App\Enums;

enum EntitlementSource: string
{
    case PURCHASE = 'PURCHASE';
    case ADMIN_GRANT = 'ADMIN_GRANT';
    case PROMO = 'PROMO';
    case MIGRATION = 'MIGRATION';
}
