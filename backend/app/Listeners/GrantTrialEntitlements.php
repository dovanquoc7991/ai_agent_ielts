<?php

namespace App\Listeners;

use App\Enums\Role;
use App\Models\User;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Auth\Events\Registered;

/**
 * Free trial on sign-up (email and social sign-in both fire Registered). Never blocks the registration: a failure is
 * reported and `entitlements:grant-trials` grants the trial later (it is idempotent).
 */
class GrantTrialEntitlements
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function handle(Registered $event): void
    {
        $user = $event->user;
        if (! $user instanceof User || $user->role !== Role::CUSTOMER) {
            return;
        }
        try {
            $this->entitlements->grantTrials($user);
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
