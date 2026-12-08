<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ChangePasswordRequest;
use App\Http\Requests\Api\V1\ProfileFieldRules;
use App\Http\Requests\Api\V1\UpdateProfileRequest;
use App\Http\Resources\Api\V1\UserResource;
use App\Services\Account\AvatarImageService;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class ProfileController extends Controller
{
    public function show(Request $request): UserResource
    {
        return new UserResource($request->user());
    }

    public function avatar(Request $request): StreamedResponse
    {
        $path = $request->user()->avatar_image_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Cache-Control' => 'private, no-store',
            'Pragma' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
            'Cross-Origin-Resource-Policy' => 'same-site',
        ]);
    }

    public function update(UpdateProfileRequest $request, AvatarImageService $images): UserResource
    {
        $user = $request->user();
        $data = $request->safe()->only(['name', 'nickname', 'phone', 'locale']);
        $emailChanged = $request->emailChanged();

        if ($emailChanged) {
            if (! Hash::check((string) $request->input('current_password'), $user->password)) {
                AuditLogger::record('auth.email_change_failed', $user, $request, [], $user);
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
            $data['email'] = $request->validated('email');
        }

        $avatar = $images->prepare($user, $request->safe()->only(ProfileFieldRules::FIELDS), $request->file('avatar_image'));
        try {
            DB::transaction(function () use ($request, $user, $data, $avatar, $emailChanged) {
                $user->fill($data);
                // Profile columns are not mass assignable: only the validated, whitelisted keys are written.
                $user->forceFill($avatar['fields']);
                $user->forceFill($request->safe()->only(UpdateProfileRequest::STUDY_GOALS));
                if ($emailChanged) {
                    $user->email_verified_at = null;
                }
                $user->save();
            });
        } catch (Throwable $error) {
            $images->delete($user, $avatar['new_path']);
            throw $error;
        }
        $images->delete($user, $avatar['old_path']);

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
