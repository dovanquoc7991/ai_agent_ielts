<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Stored entitlement status is a reporting convenience; access checks compute effective state on the fly.
Schedule::command('entitlements:expire')->everyFiveMinutes()->withoutOverlapping();
