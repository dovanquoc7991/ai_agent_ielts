<?php

namespace App\Console\Commands;

use App\Services\Exams\AttemptStateService;
use Illuminate\Console\Command;

class ExpireAttempts extends Command
{
    protected $signature = 'attempts:expire';

    protected $description = 'Grade and expire IN_PROGRESS attempts past deadline + grace; abandon long-idle no-deadline attempts (access checks never depend on this running).';

    public function handle(AttemptStateService $attempts): int
    {
        $result = $attempts->sweep();
        $this->info("Expired attempts: {$result['expired']}.");
        $this->info("Abandoned idle attempts: {$result['abandoned']}.");
        if ($result['failed'] > 0) {
            $this->warn("Failed attempts (reported, will retry next run): {$result['failed']}.");
        }

        return self::SUCCESS;
    }
}
