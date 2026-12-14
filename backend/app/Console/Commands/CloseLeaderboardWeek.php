<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Gamification\BadgeService;
use App\Services\Gamification\LeaderboardService;
use Illuminate\Console\Command;

class CloseLeaderboardWeek extends Command
{
    protected $signature = 'leaderboard:close-week';

    protected $description = 'Close finished leaderboard weeks: store the top 3 and award the weekly champion (safe to run again).';

    public function handle(LeaderboardService $leaderboard, BadgeService $badges): int
    {
        $result = $leaderboard->closeDueWeeks();
        // Outside the close transaction, and repeated on every run: a badge is only awarded once.
        foreach (User::query()->whereKey($result['champions'])->get() as $champion) {
            $badges->evaluate($champion, 'week_close');
        }
        $this->info('Closed leaderboard weeks: '.(implode(', ', $result['closed']) ?: 'none').'.');

        return self::SUCCESS;
    }
}
