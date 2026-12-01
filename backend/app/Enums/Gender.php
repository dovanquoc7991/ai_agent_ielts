<?php

namespace App\Enums;

/** Onboarding profile gender (users.gender). Personal data. */
enum Gender: string
{
    case MALE = 'male';
    case FEMALE = 'female';
    case OTHER = 'other';
    case PREFER_NOT_TO_SAY = 'prefer_not_to_say';
}
