<?php

namespace App\Console\Commands;

use App\Services\Spelling\SpellingService;
use Illuminate\Console\Command;

class ExpireSpelling extends Command
{
    protected $signature = 'spell:expire';

    protected $description = 'Mark ACTIVE spelling lab sessions past their expiry as EXPIRED (access checks never depend on this running).';

    public function handle(SpellingService $spelling): int
    {
        $this->info('Expired lab sessions: '.$spelling->sweepExpired().'.');

        return self::SUCCESS;
    }
}
