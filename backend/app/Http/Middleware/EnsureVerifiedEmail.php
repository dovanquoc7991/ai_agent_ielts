<?php

namespace App\Http\Middleware;

use App\Models\WebsiteSetting;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** ensure.verified: blocks unverified users (e.g. checkout) unless the admin toggle is switched off. */
class EnsureVerifiedEmail
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            abort(401, 'Unauthenticated.');
        }
        $required = WebsiteSetting::publicMap()['email_verification_required_for_checkout'] ?? true;
        if ($required !== false && ! $user->hasVerifiedEmail()) {
            abort(403, 'Your email address must be verified to continue.');
        }

        return $next($request);
    }
}
