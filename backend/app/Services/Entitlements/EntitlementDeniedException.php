<?php

namespace App\Services\Entitlements;

use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/** No usable entitlement covers the requested feature (renders as 403 forbidden). */
class EntitlementDeniedException extends AccessDeniedHttpException
{
    public function __construct(string $message = 'No active package covers this feature.')
    {
        parent::__construct($message);
    }
}
