<?php

namespace App\Enums;

enum MediaStatus: string
{
    case UPLOADED = 'UPLOADED';
    case READY = 'READY';
    case REJECTED = 'REJECTED';
}
