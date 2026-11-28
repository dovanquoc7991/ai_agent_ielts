<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\UserResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/**
 * Public "who am I" probe for the SPA bootstrap. Always 200: `data` is the user or null.
 * Unlike GET /me it never answers 401 for guests, so the browser console stays clean.
 */
class CurrentSessionController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->hasSession() ? Auth::guard('web')->user() : null;

        // Same rule as the `account.active` middleware: a suspended account has no session.
        if ($user && $user->status === UserStatus::SUSPENDED) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $user = null;
        }

        $payload = $user ? (new UserResource($user))->resolve($request) : null;

        return response()
            ->json(['data' => $payload])
            ->header('Cache-Control', 'no-store, private')
            ->header('Pragma', 'no-cache')
            ->header('Vary', 'Origin, Cookie');
    }
}
