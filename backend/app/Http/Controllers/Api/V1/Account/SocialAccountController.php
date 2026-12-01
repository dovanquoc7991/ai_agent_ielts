<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Models\SocialAccount;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** The signed-in user's linked Google / Facebook identities (ADR-012). Owner-scoped. */
class SocialAccountController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $accounts = $request->user()->socialAccounts()->orderBy('provider')->get(['provider', 'email', 'created_at']);

        return response()->json(['data' => $accounts->map(fn (SocialAccount $a) => [
            'provider' => $a->provider,
            'email' => $a->email,
            'linked_at' => $a->created_at?->toIso8601String(),
        ])->values()]);
    }

    /** Always allowed, even for social-only accounts: "Forgot password" can set a password later. */
    public function destroy(Request $request, string $provider): Response
    {
        $user = $request->user();
        $deleted = $user->socialAccounts()->where('provider', $provider)->delete();
        abort_if($deleted === 0, 404);

        AuditLogger::record('auth.social_unlinked', $user, $request, ['via' => $provider], $user);

        return response()->noContent();
    }
}
