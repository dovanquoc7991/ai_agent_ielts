<?php

namespace App\Console\Commands;

use App\Services\Speaking\RecordingMaintenance;
use Illuminate\Console\Command;

class PurgeRecordings extends Command
{
    protected $signature = 'recordings:purge';

    protected $description = 'Delete the audio of Speaking recordings whose retention date has passed (metadata and scores are kept).';

    public function handle(RecordingMaintenance $maintenance): int
    {
        $result = $maintenance->purge();
        $this->info("Purged recordings: {$result['purged']}.");
        if ($result['failed'] > 0) {
            $this->warn("Failed (reported, will retry next run): {$result['failed']}.");
        }

        return self::SUCCESS;
    }
}
