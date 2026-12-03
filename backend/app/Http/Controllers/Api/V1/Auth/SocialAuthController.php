<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\SocialProvider;
use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Auth\SocialSignInService;
use App\Support\AuditLogger;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;
use Laravel\Socialite\AbstractUser;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\AbstractProvider;
use Laravel\Socialite\Two\InvalidStateException;
use Symfony\Component\HttpFoundation\RedirectResponse as SymfonyRedirect;
use Throwable;

/**
 * Google / Facebook sign-in (ADR-012). Both actions are top-level browser navigations (not XHR) and always answer
 * with a redirect: to the provider, or back to the SPA. Errors never carry provider data, only a social_error code.
 */
class SocialAuthController extends Controller
{
    private const NEXT_KEY = 'social_auth.next';

    public function __construct(private readonly SocialSignInService $service) {}

    public function redirect(Request $request, string $provider): SymfonyRedirect
    {
        $provider = SocialProvider::from($provider);
        $next = SocialSignInService::safeNext($request->query('next'));
        if (! $provider->isConfigured()) {
            return $this->fail($request, 'unavailable', $next);
        }

        $next === null ? $request->session()->forget(self::NEXT_KEY) : $request->session()->put(self::NEXT_KEY, $next);

        $driver = $this->driver($provider); // stateful: `state` in the session guards the round trip
        if ($provider === SocialProvider::FACEBOOK) {
            $driver->setScopes(['email']);
        } else {
            $driver->with(['prompt' => 'select_account']); // never silently reuse the browser's current Google account
        }

        return $driver->redirect();
    }

    public function callback(Request $request, string $provider): RedirectResponse
    {
        $provider = SocialProvider::from($provider);
        $next = $request->session()->pull(self::NEXT_KEY);
        $next = is_string($next) ? $next : null;

        if (! $provider->isConfigured()) {
            return $this->fail($request, 'unavailable', $next);
        }

        $current = Auth::guard('web')->user();
        if ($current instanceof User && $current->status === UserStatus::SUSPENDED) {
            $this->endSession($request);

            return $this->fail($request, 'suspended');
        }

        if ($request->has('error')) { // consent denied / dialog closed at the provider
            return $this->fail($request, 'cancelled', $next);
        }

        try {
            $identity = $this->driver($provider)->user();
        } catch (InvalidStateException) {
            return $this->fail($request, 'failed', $next);
        } catch (Throwable $e) {
            // Exception class only: provider responses may contain codes or personal data.
            Log::warning('Social sign-in provider error.', ['provider' => $provider->value, 'exception' => $e::class]);

            return $this->fail($request, 'failed', $next);
        }
        if (! $identity instanceof AbstractUser) {
            return $this->fail($request, 'failed', $next);
        }

        $user = $this->service->resolve($provider, $identity, $current instanceof User ? $current : null, $request);
        if (is_string($user)) {
            return $this->fail($request, $user, $next);
        }

        if ($user->status === UserStatus::SUSPENDED) {
            AuditLogger::record('auth.login_blocked_suspended', null, $request, ['via' => $provider->value], $user);

            return $this->fail($request, 'suspended');
        }

        if (! $current instanceof User) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate(); // session fixation guard
            $user->forceFill(['last_login_at' => now()])->saveQuietly();
            AuditLogger::record('auth.login', $user, $request, ['via' => $provider->value], $user);
        }

        return redirect()->away($this->frontend(SocialSignInService::landingPath($next, $user), $request));
    }

    /**
     * Socialite driver with an absolute redirect URI built from APP_URL, never from the request Host header. The same
     * URI is sent on the authorize redirect and on the token exchange, and must be registered at the provider.
     */
    private function driver(SocialProvider $provider): AbstractProvider
    {
        /** @var AbstractProvider $driver */
        $driver = Socialite::driver($provider->value);

        return $driver->redirectUrl(rtrim((string) config('app.url'), '/').'/api/v1/auth/'.$provider->value.'/callback');
    }

    /**
     * Signed-out visitors go to /login?social_error=code (plus the safe next, so the login page can continue there).
     * A signed-in user ("Connect" from the profile) goes back
     * to the safe next / default page with the code appended, so the session is not bounced to /login.
     */
    private function fail(Request $request, string $code, ?string $next = null): RedirectResponse
    {
        $user = Auth::guard('web')->user();
        if (! $user instanceof User) {
            return redirect()->away($this->frontend('/login?social_error='.$code.($next !== null ? '&next='.rawurlencode($next) : ''), $request));
        }
        $path = SocialSignInService::landingPath($next, $user);

        [$beforeHash, $hash] = array_pad(explode('#', $path, 2), 2, null);
        $target = $beforeHash.(str_contains($beforeHash, '?') ? '&' : '?').'social_error='.$code.($hash !== null ? '#'.$hash : '');

        return redirect()->away($this->frontend($target, $request));
    }

    private function frontend(string $path, ?Request $request = null): string
    {
        $configured = rtrim((string) config('site.frontend_url'), '/');
        if (! $request) {
            return $configured.$path;
        }

        // Browser navigations may carry the SPA origin even when the API was started with a
        // different local hostname. Use it only when it is explicitly allow-listed by CORS.
        // Provider callbacks usually have no useful Referer, so they safely fall back to config.
        foreach ([$request->header('Origin'), $request->header('Referer')] as $value) {
            if (! is_string($value) || $value === '') {
                continue;
            }
            $parts = parse_url($value);
            if (! is_array($parts) || ! isset($parts['scheme'], $parts['host'])) {
                continue;
            }
            $origin = $parts['scheme'].'://'.$parts['host'].(isset($parts['port']) ? ':'.$parts['port'] : '');
            if (in_array($origin, config('cors.allowed_origins', []), true)) {
                return $origin.$path;
            }
        }

        return $configured.$path;
    }

    private function endSession(Request $request): void
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
    }
}
