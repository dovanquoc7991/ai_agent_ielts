<?php

namespace App\Enums;

/** The three test kinds (product decision 2026-12-08): a full test, one whole skill, or one part. */
enum ExamMode: string
{
    case FULL_MOCK = 'FULL_MOCK';
    case SKILL_TEST = 'SKILL_TEST';
    case PART_TEST = 'PART_TEST';
}
