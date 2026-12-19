<?php

namespace App\Providers;

use App\Contracts\Payments\PaymentGateway;
use App\Enums\UserStatus;
use App\Models\User;
use App\Services\Admin\AiSettings;
use App\Services\Payments\UnavailablePaymentGateway;
use App\Services\Writing\AiEvaluationProvider;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(PaymentGateway::class, UnavailablePaymentGateway::class);
        // Writing AI provider chosen by the admin settings (the active provider); tests bind a FakeAiProvider instance.
        $this->app->scoped(AiSettings::class);
        $this->app->bind(AiEvaluationProvider::class, fn () => app(AiSettings::class)->resolveProvider());
    }

    public function boot(): void
    {
        // Cookie-only SPA auth (ADR-002): never read bearer tokens. There is no personal_access_tokens table, so a
        // lookup for an `Authorization: Bearer ...` header would fail with a 500 instead of a plain 401.
        Sanctum::getAccessTokenFromRequestUsing(fn () => null);

        // A signed-in page sends about 16 requests (twice that in development), so browsing needs more room than a guest.
        RateLimiter::for('api', fn (Request $request) => $request->user()
            ? Limit::perMinute(240)->by($request->user()->getAuthIdentifier())
            : Limit::perMinute(60)->by($request->ip()));
        $emailKey = fn (Request $r) => Str::limit(Str::lower(trim((string) $r->input('email'))), 120, '');

        // Login is limited by App\Http\Middleware\ThrottleLoginFailures (failed attempts only).

        // Session probe used by the SPA on every page load: generous, separate bucket from 'api'.
        RateLimiter::for('session-probe', fn (Request $r) => Limit::perMinute(120)->by('session-probe:'.$r->ip()));
        RateLimiter::for('register', fn (Request $r) => [
            Limit::perMinute(5)->by($r->ip()),
            Limit::perHour(10)->by($r->ip()),
        ]);
        RateLimiter::for('forgot', fn (Request $r) => [
            Limit::perMinute(3)->by($r->ip().'|'.$emailKey($r)),
            Limit::perHour(10)->by($r->ip()),
        ]);
        RateLimiter::for('reset', fn (Request $r) => Limit::perMinute(5)->by($r->ip()));
        // Google / Facebook redirect + callback (ADR-012): a sign-in needs two hits. These are browser navigations,
        // so a trip sends the browser back to the SPA login page instead of a raw JSON 429.
        RateLimiter::for('social-auth', fn (Request $r) => Limit::perMinute(20)->by('social:'.$r->ip())
            ->response(fn (Request $request, array $headers) => redirect()->away(
                rtrim((string) config('site.frontend_url'), '/').'/login?social_error=rate_limited', 302, $headers,
            )));
        RateLimiter::for('verification', fn (Request $r) => Limit::perMinute(10)->by($r->ip()));
        RateLimiter::for('resend', fn (Request $r) => Limit::perMinute(3)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));
        RateLimiter::for('password-change', fn (Request $r) => Limit::perMinute(5)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));
        RateLimiter::for('profile', fn (Request $r) => Limit::perMinute(20)->by('u:'.($r->user()?->getAuthIdentifier() ?? $r->ip())));

        $uid = fn (Request $r) => 'u:'.($r->user()?->getAuthIdentifier() ?? $r->ip());
        // Schedule (ADR-019): marking notifications read and enrolling in courses.
        RateLimiter::for('notification-read', fn (Request $r) => Limit::perMinute(60)->by($uid($r)));
        RateLimiter::for('course-enroll', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        RateLimiter::for('study-session-write', fn (Request $r) => Limit::perMinute(60)->by($uid($r)));
        RateLimiter::for('subscription-write', fn (Request $r) => Limit::perMinute(5)->by($uid($r)));
        RateLimiter::for('refund-request', fn (Request $r) => Limit::perHour(5)->by($uid($r)));
        // Vocabulary Track VT-1 (DRAFT): learner writes (my words, personal decks, settings).
        RateLimiter::for('vocab-write', fn (Request $r) => Limit::perMinute(60)->by($uid($r)));
        RateLimiter::for('vocab-upload', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        // ADR-021: one picture per visible leaderboard row, so its own, larger bucket.
        RateLimiter::for('leaderboard-avatar', fn (Request $r) => Limit::perMinute(300)->by($uid($r)));
        // VT-2: review batches (an offline client replays many events at once).
        RateLimiter::for('vocab-review', fn (Request $r) => Limit::perMinute(120)->by($uid($r)));
        // VT-3: game answers (one request per round).
        RateLimiter::for('vocab-game', fn (Request $r) => Limit::perMinute(90)->by($uid($r)));
        // VT-4: lab answers (one request per item) and lab session writes (create, finish).
        RateLimiter::for('spell-answer', fn (Request $r) => Limit::perMinute(90)->by($uid($r)));
        RateLimiter::for('spell-write', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        RateLimiter::for('admin-confirm', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        // Admin (Sprint 5). Per admin user, in addition to the global limit.
        RateLimiter::for('admin-write', fn (Request $r) => Limit::perMinute(60)->by($uid($r)));
        RateLimiter::for('admin-upload', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        RateLimiter::for('admin-sensitive', fn (Request $r) => Limit::perMinute(5)->by($uid($r)));
        // Sprint 7 exam management: publish locks and re-validates a whole version; validate and preview compose one.
        RateLimiter::for('admin-publish', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        // Vocabulary AI drafting: each call is one paid AI request.
        RateLimiter::for('admin-ai-draft', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        RateLimiter::for('admin-exam-check', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        // Sprint 8 student attempts. Autosave and the media stream have their own buckets (the route removes the global limit).
        RateLimiter::for('exam-start', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        RateLimiter::for('billing-checkout', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        RateLimiter::for('exam-heartbeat', fn (Request $r) => Limit::perMinute(12)->by($uid($r).'|'.$r->route('id')));
        RateLimiter::for('study-heartbeat', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        RateLimiter::for('exam-autosave', fn (Request $r) => Limit::perMinute(90)->by($uid($r)));
        // Short window for AI evaluation requests (the monthly limits are counted in ai_usage_counters).
        RateLimiter::for('writing-ai', fn (Request $r) => Limit::perMinute(app(AiSettings::class)->get('rate_per_minute'))->by($uid($r)));
        RateLimiter::for('exam-submit', fn (Request $r) => Limit::perMinute(10)->by($uid($r)));
        RateLimiter::for('exam-media', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        // Speaking recording (Sprint 11): segments arrive about every 5 s, so the bucket is per user and recording.
        RateLimiter::for('speaking-upload', fn (Request $r) => Limit::perMinute(30)->by($uid($r).'|'.$r->route('id')));
        RateLimiter::for('speaking-write', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        RateLimiter::for('speaking-playback', fn (Request $r) => Limit::perMinute(30)->by($uid($r)));
        RateLimiter::for('exam-stream', fn (Request $r) => Limit::perMinute(120)->by('stream:'.$r->ip().':'.$r->route('id')));

        // Second line of defence behind the `role:ADMIN` middleware (used by the admin Form Requests).
        Gate::define('admin-access', fn (User $user) => $user->isAdmin() && $user->status === UserStatus::ACTIVE);

        RateLimiter::for('contact', fn (Request $request) => Limit::perHour(5)->by($request->ip().'|'.strtolower(trim((string) $request->input('email')))));
    }
}
