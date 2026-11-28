<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class EmailVerificationController extends Controller
{
    /** Guarded by the `signed:relative` middleware (tamper + expiry). No session needed. */
    public function verify(Request $request, int $id, string $hash): JsonResponse
    {
        $user = User::find($id);

        // Same 403 for unknown id and wrong hash (no enumeration).
        if (! $user || ! hash_equals(sha1($user->getEmailForVerification()), $hash)) {
            abort(403, 'This verification link is invalid or has expired.');
        }

        if (! $user->hasVerifiedEmail() && $user->markEmailAsVerified()) {
            event(new Verified($user));
        }

        return response()->json(['message' => 'Your email address has been verified.', 'data' => ['email_verified' => true]]);
    }

    public function resend(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user->hasVerifiedEmail()) {
            $user->sendEmailVerificationNotification();
        }

        return response()->json(['message' => 'If your email address is not yet verified, a new link has been sent.'], 202);
    }
}
