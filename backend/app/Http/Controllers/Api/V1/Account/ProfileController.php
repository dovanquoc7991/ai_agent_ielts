<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ChangePasswordRequest;
use App\Http\Requests\Api\V1\UpdateProfileRequest;
use App\Http\Resources\Api\V1\UserResource;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function show(Request $request): UserResource
    {
        return new UserResource($request->user());
    }

    public function update(UpdateProfileRequest $request): UserResource
    {
        $user = $request->user();
        $data = $request->safe()->only(['name', 'phone', 'locale']);
        $emailChanged = $request->emailChanged();

        if ($emailChanged) {
            if (! Hash::check((string) $request->input('current_password'), $user->password)) {
                AuditLogger::record('auth.email_change_failed', $user, $request, [], $user);
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
            $data['email'] = $request->validated('email');
        }

        $user->fill($data);
        if ($emailChanged) {
            $user->email_verified_at = null;
        }
        $user->save();

        if ($emailChanged) {
            $user->sendEmailVerificationNotification();
            AuditLogger::record('auth.email_changed', $user, $request, [], $user);
        }

        return new UserResource($user->refresh());
    }

    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $user = $request->user();

        if (! Hash::check($request->string('current_password')->toString(), $user->password)) {
            AuditLogger::record('auth.password_change_failed', $user, $request, [], $user);
            throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
        }

        $user->forceFill([
            'password' => $request->string('password')->toString(),
            'remember_token' => Str::random(60),
        ])->save();

        $current = $request->hasSession() ? $request->session()->getId() : null;
        $revoked = UserSessions::revokeOthers($user, $current);
        AuditLogger::record('auth.password_changed', $user, $request, ['other_sessions_revoked' => $revoked], $user);

        return response()->json(['message' => 'Your password has been changed.']);
    }
}
