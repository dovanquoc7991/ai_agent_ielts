<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->alias([
            'abilities' => \Laravel\Sanctum\Http\Middleware\CheckAbilities::class,
            'ability'  => \Laravel\Sanctum\Http\Middleware\CheckForAnyAbility::class,
            'check.token.expiry' => \App\Http\Middleware\CheckTokenExpiry::class,
        ]);
    })

    ->withExceptions(function (Exceptions $exceptions): void {
        // Always answer API auth failures with JSON 401 (never redirect to a
        // non-existent "login" route, which produced an HTML 500 page).
        $exceptions->render(function (\Illuminate\Auth\AuthenticationException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['message' => 'Session expired'], 401);
            }
        });
    })->create();
