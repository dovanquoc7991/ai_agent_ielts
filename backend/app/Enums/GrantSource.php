<?php

namespace App\Enums;

/** How a bundle grant came to be: paid, free trial claim, or given by an admin. */
enum GrantSource: string
{
    case PURCHASE = 'PURCHASE';
    case TRIAL = 'TRIAL';
    case ADMIN = 'ADMIN';
}
