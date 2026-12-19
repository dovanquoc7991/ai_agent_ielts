<?php

namespace App\Console\Commands;

use App\Services\Speaking\RecordingMaintenance;
use Illuminate\Console\Command;

class SweepRecordings extends Command
{
    protected $signature = 'recordings:sweep';

    protected $description = 'Interrupt stale Speaking uploads, lock takes of ended attempts and remove orphan segment files.';

    public function handle(RecordingMaintenance $maintenance): int
    {
        $r = $maintenance->sweep();
        $this->info("Interrupted: {$r['interrupted']}. Locked: {$r['locked']}. Orphan segments removed: {$r['orphans']}.");
        if ($r['failed'] > 0) {
            $this->warn("Failed (reported, will retry next run): {$r['failed']}.");
        }

        return self::SUCCESS;
    }
}
