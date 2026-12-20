<?php

namespace App\Enums;

/** Lifecycle of a sellable exam bundle: the shop lists PUBLISHED only; ARCHIVED hides it but keeps grants working. */
enum BundleStatus: string
{
    case DRAFT = 'DRAFT';
    case PUBLISHED = 'PUBLISHED';
    case ARCHIVED = 'ARCHIVED';
}
