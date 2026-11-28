<?php

namespace App\Console\Commands;

use App\Services\Entitlements\EntitlementService;
use Illuminate\Console\Command;

class ExpireEntitlements extends Command
{
    protected $signature = 'entitlements:expire';

    protected $description = 'Flip lapsed entitlements to EXPIRED / EXHAUSTED (access checks never depend on this running).';

    public function handle(EntitlementService $entitlements): int
    {
        $r = $entitlements->expireDue();
        $this->info("Expired: {$r['expired']}, exhausted: {$r['exhausted']}.");

        return self::SUCCESS;
    }
}
