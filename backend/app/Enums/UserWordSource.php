<?php

namespace App\Enums;

enum UserWordSource: string
{
    case MANUAL = 'MANUAL';
    case BANK = 'BANK';
    case READING = 'READING';
    case LISTENING = 'LISTENING';
    case MISTAKE = 'MISTAKE';
}
