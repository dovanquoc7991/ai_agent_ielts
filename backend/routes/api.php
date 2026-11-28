<?php

use App\Http\Controllers\Api\V1\Public\PackageController;
use App\Http\Controllers\Api\V1\Public\SettingsController;
use App\Http\Controllers\Api\V1\Account\DashboardController;
use App\Http\Controllers\Api\V1\Account\ProfileController;
use App\Http\Controllers\Api\V1\Account\SessionController;
use App\Http\Controllers\Api\V1\Admin\PingController as AdminPingController;
use App\Http\Controllers\Api\V1\Auth\EmailVerificationController;
use App\Http\Controllers\Api\V1\Auth\LoginController;
use App\Http\Controllers\Api\V1\Auth\LogoutController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\Auth\RegisterController;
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

    // --- Auth (Sanctum SPA cookie mode; CSRF enforced for stateful origins) ---
    Route::prefix('auth')->group(function () {
        Route::post('/register', RegisterController::class)->middleware('throttle:register');
        Route::post('/login', LoginController::class)->middleware('throttle:login');
        Route::post('/logout', LogoutController::class);
        Route::post('/forgot-password', [PasswordResetController::class, 'forgot'])->middleware('throttle:forgot');
        Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:reset');
        Route::post('/email/verify/{id}/{hash}', [EmailVerificationController::class, 'verify'])
            ->middleware(['signed:relative', 'throttle:verification'])
            ->whereNumber('id')->where('hash', '[a-f0-9]{40}')
            ->name('verification.verify');
        Route::post('/email/resend', [EmailVerificationController::class, 'resend'])
            ->middleware(['auth:sanctum', 'account.active', 'throttle:resend']);
    });

    // --- Authenticated customer area ---
    Route::middleware(['auth:sanctum', 'account.active'])->group(function () {
        Route::get('/me', [ProfileController::class, 'show']);
        Route::patch('/me', [ProfileController::class, 'update'])->middleware('throttle:profile');
        Route::match(['put', 'patch'], '/me/password', [ProfileController::class, 'changePassword'])->middleware('throttle:password-change');
        Route::get('/me/sessions', [SessionController::class, 'index']);
        Route::delete('/me/sessions', [SessionController::class, 'destroyOthers']);
        Route::delete('/me/sessions/{id}', [SessionController::class, 'destroy'])->where('id', '[a-f0-9]{64}');

        Route::prefix('account')->group(function () {
            Route::get('/overview', [DashboardController::class, 'overview']);
            Route::get('/packages', [DashboardController::class, 'packages']);
            Route::get('/orders', [DashboardController::class, 'orders']);
            Route::get('/orders/{publicId}', [DashboardController::class, 'order'])->where('publicId', '[A-Za-z0-9]{26}');
            Route::get('/payments', [DashboardController::class, 'payments']);
        });

        // Authorization matrix probe (guest 401, customer 403, admin 200).
        Route::get('/admin/ping', AdminPingController::class)->middleware('role:ADMIN');
    });
});
