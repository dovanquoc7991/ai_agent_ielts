<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class SessionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $current = $request->hasSession() ? $request->session()->getId() : null;

        return response()->json(['data' => UserSessions::list($request->user(), $current)]);
    }

    public function destroy(Request $request, string $id): Response
    {
        $user = $request->user();
        $raw = UserSessions::resolve($user, $id); // only among the caller's own sessions
        abort_if($raw === null, 404);

        if ($request->hasSession() && hash_equals($raw, $request->session()->getId())) {
            abort(422, 'The current session cannot be revoked here. Use logout instead.');
        }

        UserSessions::delete($user, $raw);
        AuditLogger::record('auth.session_revoked', $user, $request, [], $user);

        return response()->noContent();
    }

    public function destroyOthers(Request $request): JsonResponse
    {
        $current = $request->hasSession() ? $request->session()->getId() : null;
        $count = UserSessions::revokeOthers($request->user(), $current);
        AuditLogger::record('auth.sessions_revoked_others', $request->user(), $request, ['count' => $count], $request->user());

        return response()->json(['data' => ['revoked' => $count]]);
    }
}
