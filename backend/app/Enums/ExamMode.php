<?php

namespace App\Enums;

enum ExamMode: string
{
    case PRACTICE = 'PRACTICE';
    case PART_TEST = 'PART_TEST';
    case FULL_MOCK = 'FULL_MOCK';
}
