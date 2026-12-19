<?php

namespace App\Enums;

/** Lifecycle of a vocabulary pack: learners see PUBLISHED packs only; ARCHIVED keeps the learner step rows. */
enum PackStatus: string
{
    case DRAFT = 'DRAFT';
    case PUBLISHED = 'PUBLISHED';
    case ARCHIVED = 'ARCHIVED';
}
