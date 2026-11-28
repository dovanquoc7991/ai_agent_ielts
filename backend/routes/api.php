<?php

use App\Http\Controllers\Api\V1\Public\PackageController;
use App\Http\Controllers\Api\V1\Public\SettingsController;
use App\Http\Controllers\HealthController;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

// Unversioned liveness probe: no DB, no session, no throttle.
Route::get('/health', HealthController::class)
    ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class, ThrottleRequests::class.':api']);

Route::prefix('v1')->group(function () {
    Route::get('/packages', [PackageController::class, 'index']);
    Route::get('/packages/{slug}', [PackageController::class, 'show'])
        ->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::get('/settings/public', SettingsController::class);
    Route::get('/faqs', \App\Http\Controllers\Api\V1\Public\FaqController::class);
    Route::get('/sitemap-data', [\App\Http\Controllers\Api\V1\Public\SitemapController::class, 'data']);
    Route::post('/contact', [\App\Http\Controllers\Api\V1\Public\ContactController::class, 'store'])->middleware('throttle:contact');
});
