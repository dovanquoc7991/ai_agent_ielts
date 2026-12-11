<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Stored entitlement status is a reporting convenience; access checks compute effective state on the fly.
Schedule::command('entitlements:expire')->everyFiveMinutes()->withoutOverlapping();

// Sprint 8: grade and expire attempts past deadline + grace, abandon long-idle no-deadline attempts. Expiry is also
// enforced lazily on every attempt access.
// The mutex expires after 10 minutes, so a crashed run cannot block the sweep for the default 24 hours.
Schedule::command('attempts:expire')->everyMinute()->withoutOverlapping(10);

// VT-3: abandon vocabulary game sessions past their expiry (also enforced lazily on every access).
Schedule::command('games:expire')->everyFiveMinutes()->withoutOverlapping(10);

// VT-4: expire Listening Spelling Lab sessions past their expiry (also enforced lazily on every access).
Schedule::command('spell:expire')->everyFiveMinutes()->withoutOverlapping(10);
