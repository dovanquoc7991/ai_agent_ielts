<?php

namespace App\Http\Middleware;

use App\Support\AuditLogger;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Usage: role:ADMIN. Guests get 401 (auth runs first), wrong role gets 403 and an audit entry. */
class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        if (! $user) {
            abort(401, 'Unauthenticated.');
        }
        if (! in_array($user->role?->value, $roles, true)) {
            AuditLogger::record('authz.denied', $user, $request, [
                'method' => $request->method(),
                'path' => '/'.ltrim($request->path(), '/'),
                'required_roles' => $roles,
            ]);
            abort(403, 'You do not have permission to perform this action.');
        }

        return $next($request);
    }
}
