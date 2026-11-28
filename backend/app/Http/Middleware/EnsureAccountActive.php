<?php

namespace App\Http\Middleware;

use App\Enums\UserStatus;
use App\Support\UserSessions;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/** Kills the session of an account suspended after login. */
class EnsureAccountActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user && $user->status === UserStatus::SUSPENDED) {
            UserSessions::revokeOthers($user, null);
            if ($request->hasSession()) {
                Auth::guard('web')->logout();
                $request->session()->invalidate();
            }
            abort(403, 'This account is currently unavailable. Please contact support.');
        }

        return $next($request);
    }
}
