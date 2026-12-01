<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/** 403 with code `onboarding_required`: a customer has not completed the onboarding survey yet (ADR-014). */
class OnboardingRequiredException extends AccessDeniedHttpException
{
    public function __construct()
    {
        parent::__construct('Please complete your profile to continue.');
    }
}
