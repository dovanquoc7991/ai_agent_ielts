<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ForgotPasswordRequest;
use App\Http\Requests\Api\V1\ResetPasswordRequest;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class PasswordResetController extends Controller
{
    public const GENERIC = 'If an account exists for that email address, a password reset link has been sent.';

    public function forgot(ForgotPasswordRequest $request): JsonResponse
    {
        $email = Str::lower(trim($request->string('email')->toString()));

        // Work happens after the response so timing and shape never depend on whether the account exists.
        app()->terminating(function () use ($email) {
            try {
                Password::sendResetLink(['email' => $email]);
            } catch (Throwable $e) {
                report($e);
            }
        });

        return response()->json(['message' => self::GENERIC], 202);
    }

    public function reset(ResetPasswordRequest $request): JsonResponse
    {
        $status = Password::reset(
            [
                'email' => Str::lower(trim($request->string('email')->toString())),
                'token' => $request->string('token')->toString(),
                'password' => $request->string('password')->toString(),
                'password_confirmation' => $request->string('password_confirmation')->toString(),
            ],
            function (User $user, string $password) use ($request) {
                $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
                UserSessions::revokeOthers($user, null); // every session ends
                event(new PasswordReset($user));
                AuditLogger::record('auth.password_reset', $user, $request, [], $user);
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => ['This password reset link is invalid or has expired.']]);
        }

        return response()->json(['message' => 'Your password has been reset. You can now sign in.']);
    }
}
