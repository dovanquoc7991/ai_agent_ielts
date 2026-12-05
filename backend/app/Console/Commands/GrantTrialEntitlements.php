<?php

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\User;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Console\Command;

class GrantTrialEntitlements extends Command
{
    protected $signature = 'entitlements:grant-trials';

    protected $description = 'Grant the free trial (3 attempts per skill) to every customer that does not have it yet. Idempotent.';

    public function handle(EntitlementService $entitlements): int
    {
        $users = 0;
        $granted = 0;
        User::query()->where('role', Role::CUSTOMER->value)->chunkById(200, function ($chunk) use ($entitlements, &$users, &$granted) {
            foreach ($chunk as $user) {
                $users++;
                $granted += $entitlements->grantTrials($user);
            }
        });
        $this->info("Customers checked: $users, trial entitlements created: $granted.");

        return self::SUCCESS;
    }
}
