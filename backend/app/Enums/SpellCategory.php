<?php

namespace App\Enums;

enum SpellCategory: string
{
    case ALPHABET = 'ALPHABET';
    case NAME = 'NAME';
    case PHONE = 'PHONE';
    case ADDRESS = 'ADDRESS';
    case STREET = 'STREET';
    case TOWN = 'TOWN';
    case POSTCODE_PATTERN = 'POSTCODE_PATTERN';
    case PHONE_FORMAT = 'PHONE_FORMAT';
    case EMAIL_DOMAIN = 'EMAIL_DOMAIN';
    case FILLER_PHRASE = 'FILLER_PHRASE';
    // VT-5: lab categories SPL-05 / SPL-06 and the adaptive session (its items keep their own category).
    case DATE_TIME = 'DATE_TIME';
    case EMAIL_WEB = 'EMAIL_WEB';
    case WEAK_SPOTS = 'WEAK_SPOTS';
}
