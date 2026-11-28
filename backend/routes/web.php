<?php

use Illuminate\Support\Facades\Route;

// Stateless and cacheable: no session, cookies or CSRF so no Set-Cookie is emitted.
Route::get('/sitemap.xml', [\App\Http\Controllers\Api\V1\Public\SitemapController::class, 'xml'])
    ->withoutMiddleware([
        \Illuminate\Cookie\Middleware\EncryptCookies::class,
        \Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse::class,
        \Illuminate\Session\Middleware\StartSession::class,
        \Illuminate\View\Middleware\ShareErrorsFromSession::class,
        \Illuminate\Foundation\Http\Middleware\PreventRequestForgery::class,
    ]);

Route::get('/', function () {
    return view('welcome');
});
