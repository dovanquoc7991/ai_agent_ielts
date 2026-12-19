<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Sprint 8: grade and expire attempts past deadline + grace, abandon long-idle no-deadline attempts. Expiry is also
// enforced lazily on every attempt access.
// The mutex expires after 10 minutes, so a crashed run cannot block the sweep for the default 24 hours.
Schedule::command('attempts:expire')->everyMinute()->withoutOverlapping(10);

// VT-3: abandon vocabulary game sessions past their expiry (also enforced lazily on every access).
Schedule::command('games:expire')->everyFiveMinutes()->withoutOverlapping(10);

// VT-4: expire Listening Spelling Lab sessions past their expiry (also enforced lazily on every access).
Schedule::command('spell:expire')->everyFiveMinutes()->withoutOverlapping(10);

// ADR-021: close finished leaderboard weeks. Idempotent and hourly, so a missed or failed run is retried;
// the first run of a new week is Monday 00:05 local time.
Schedule::command('leaderboard:close-week')->hourlyAt(5)->withoutOverlapping(30);

// Sprint 11: Speaking recordings. The sweep interrupts stale uploads and removes orphan segment files; the purge deletes
// audio past its retention date (daily, tolerant of missing files). Neither is needed for access checks.
Schedule::command('recordings:sweep')->everyTenMinutes()->withoutOverlapping(10);
Schedule::command('recordings:purge')->dailyAt('03:20')->withoutOverlapping(60);
