<?php

namespace App\Enums;

enum ScheduleKind: string
{
    case EXAM = 'EXAM';
    case COURSE = 'COURSE';
    case EVENT = 'EVENT';
}
