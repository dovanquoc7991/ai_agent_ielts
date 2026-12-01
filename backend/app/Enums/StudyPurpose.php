<?php

namespace App\Enums;

/** Why the learner is taking IELTS (users.study_purpose). */
enum StudyPurpose: string
{
    case STUDY_ABROAD = 'study_abroad';
    case IMMIGRATION = 'immigration';
    case WORK = 'work';
    case SCHOOL = 'school';
    case OTHER = 'other';
}
