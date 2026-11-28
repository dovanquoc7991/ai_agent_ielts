<?php

namespace App\Enums;

enum ContactStatus: string
{
    case NEW = 'NEW';
    case READ = 'READ';
    case REPLIED = 'REPLIED';
    case SPAM = 'SPAM';
}
