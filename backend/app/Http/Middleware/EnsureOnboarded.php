<?php

namespace App\Http\Middleware;

use App\Exceptions\OnboardingRequiredException;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** onboarded: every non-admin must finish the onboarding survey first (ADR-014; fails closed for any future role). */
class EnsureOnboarded
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin() && ! $user->isOnboarded()) {
            throw new OnboardingRequiredException;
        }

        return $next($request);
    }
}
