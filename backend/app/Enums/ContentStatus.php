<?php

namespace App\Enums;

enum ContentStatus: string
{
    case DRAFT = 'DRAFT';
    case READY = 'READY';
    case ARCHIVED = 'ARCHIVED';
}
