<?php

namespace App\Providers;

use App\Support\AuditLogger;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(60)->by($request->user()?->getAuthIdentifier() ?: $request->ip()));
        $emailKey = fn (Request $r) => Str::limit(Str::lower(trim((string) $r->input('email'))), 120, '');

        RateLimiter::for('login', fn (Request $r) => [
            Limit::perMinute(5)->by($r->ip().'|'.$emailKey($r))->response(function (Request $req, array $headers) use ($emailKey) {
                // Audit a lockout once per window, not on every blocked attempt.
                $key = 'audit:lockout:'.md5($req->ip().'|'.$emailKey($req));
                if (Cache::add($key, 1, 60)) {
                    AuditLogger::record('auth.login_locked_out', null, $req, ['email_ref' => AuditLogger::emailHash($emailKey($req))]);
                }

                // Thrown (not returned) so the shared error envelope renders it with Retry-After.
                throw new ThrottleRequestsException('', null, $headers);
            }),
            Limit::perMinute(30)->by('ip:'.$r->ip()),
        ]);
        RateLimiter::for('register', fn (Request $r) => [
            Limit::perMinute(5)->by($r->ip()),
            Limit::perHour(10)->by($r->ip()),
        ]);
        RateLimiter::for('forgot', fn (Request $r) => [
            Limit::perMinute(3)->by($r->ip().'|'.$emailKey($r)),
            Limit::perHour(10)->by($r->ip()),
        ]);
        RateLimiter::for('reset', fn (Request $r) => Limit::perMinute(5)->by($r->ip()));
        RateLimiter::for('verification', fn (Request $r) => Limit::perMinute(10)->by($r->ip()));
        RateLimiter::for('resend', fn (Request $r) => Limit::perMinute(3)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));
        RateLimiter::for('password-change', fn (Request $r) => Limit::perMinute(5)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));
        RateLimiter::for('profile', fn (Request $r) => Limit::perMinute(20)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));

        RateLimiter::for('contact', fn (Request $request) => Limit::perHour(5)->by($request->ip().'|'.strtolower(trim((string) $request->input('email')))));
    }
}
