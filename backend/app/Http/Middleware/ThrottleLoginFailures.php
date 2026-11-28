<?php

namespace App\Http\Middleware;

use App\Support\AuditLogger;
use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Login limiter that only counts FAILED attempts.
 *
 * - 5 failures / minute per IP + email, 30 failures / minute per IP (safety cap).
 * - The attempt is counted up front (so parallel guesses cannot race past the limit) and the
 *   charge is refunded when the login succeeds; a success also clears the IP + email counter.
 * - Once a bucket is exhausted, further attempts are rejected even with the right password.
 * - Unknown email and wrong password are indistinguishable (both count the same way).
 */
class ThrottleLoginFailures
{
    public const MAX_PER_IDENTITY = 5;

    public const MAX_PER_IP = 30;

    public const DECAY_SECONDS = 60;

    public function __construct(private readonly RateLimiter $limiter) {}

    public function handle(Request $request, Closure $next): Response
    {
        $email = Str::limit(Str::lower(trim((string) $request->input('email'))), 120, '');
        $identityKey = 'login:id:'.sha1($request->ip().'|'.$email);
        $ipKey = 'login:ip:'.sha1((string) $request->ip());

        $identityBlocked = $this->limiter->tooManyAttempts($identityKey, self::MAX_PER_IDENTITY);
        $ipBlocked = $this->limiter->tooManyAttempts($ipKey, self::MAX_PER_IP);

        if ($identityBlocked || $ipBlocked) {
            $key = $identityBlocked ? $identityKey : $ipKey;
            $limit = $identityBlocked ? self::MAX_PER_IDENTITY : self::MAX_PER_IP;

            // Audit a lockout once per window, not on every blocked attempt.
            if (Cache::add('audit:lockout:'.md5($request->ip().'|'.$email), 1, self::DECAY_SECONDS)) {
                AuditLogger::record('auth.login_locked_out', null, $request, ['email_ref' => AuditLogger::emailHash($email)]);
            }

            $retryAfter = max(1, $this->limiter->availableIn($key));

            // Thrown so the shared error envelope renders it (429 rate_limited + Retry-After).
            throw new ThrottleRequestsException('', null, [
                'Retry-After' => $retryAfter,
                'X-RateLimit-Limit' => $limit,
                'X-RateLimit-Remaining' => 0,
                'X-RateLimit-Reset' => time() + $retryAfter,
            ]);
        }

        // Count the attempt before running the controller; refund on success.
        $this->limiter->hit($identityKey, self::DECAY_SECONDS);
        $this->limiter->hit($ipKey, self::DECAY_SECONDS);

        $response = $next($request);

        if ($response->isSuccessful()) {
            $this->limiter->clear($identityKey);
            if ($this->limiter->attempts($ipKey) > 0) {
                $this->limiter->decrement($ipKey, self::DECAY_SECONDS);
            }
        } elseif ($response->getStatusCode() === 403) {
            // Correct password on a suspended account (or non-stateful origin): not a guess, refund.
            $this->limiter->decrement($identityKey, self::DECAY_SECONDS);
            $this->limiter->decrement($ipKey, self::DECAY_SECONDS);
        }

        return $response;
    }
}
