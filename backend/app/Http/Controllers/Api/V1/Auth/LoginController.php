<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\LoginRequest;
use App\Http\Resources\Api\V1\UserResource;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class LoginController extends Controller
{
    public function __invoke(LoginRequest $request): JsonResponse
    {
        abort_unless($request->hasSession(), 403, 'Requests must originate from the application.');

        $email = Str::lower(trim($request->string('email')->toString()));
        $password = $request->string('password')->toString();
        $user = User::where('email', $email)->first();

        // Always perform one hash operation so unknown emails cost the same as wrong passwords.
        if ($user) {
            $valid = Hash::check($password, $user->password);
        } else {
            Hash::make($password);
            $valid = false;
        }

        if (! $valid) {
            AuditLogger::record('auth.login_failed', null, $request, ['email_ref' => AuditLogger::emailHash($email)], $user);

            throw ValidationException::withMessages(['email' => ['Invalid credentials.']]);
        }

        if ($user->status === UserStatus::SUSPENDED) {
            AuditLogger::record('auth.login_blocked_suspended', null, $request, [], $user);

            abort(403, 'This account is currently unavailable. Please contact support.');
        }

        Auth::guard('web')->login($user, $request->boolean('remember'));
        $request->session()->regenerate(); // session fixation guard
        $user->forceFill(['last_login_at' => now()])->saveQuietly();
        AuditLogger::record('auth.login', $user, $request, [], $user);

        return (new UserResource($user))->response();
    }
}
