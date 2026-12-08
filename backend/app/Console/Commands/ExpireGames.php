<?php

namespace App\Console\Commands;

use App\Services\Games\GameService;
use Illuminate\Console\Command;

class ExpireGames extends Command
{
    protected $signature = 'games:expire';

    protected $description = 'Mark ACTIVE vocabulary game sessions past their expiry as ABANDONED (access checks never depend on this running).';

    public function handle(GameService $games): int
    {
        $this->info('Abandoned game sessions: '.$games->sweepExpired().'.');

        return self::SUCCESS;
    }
}
