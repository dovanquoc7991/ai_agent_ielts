<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\RegisterRequest;
use App\Http\Resources\Api\V1\UserResource;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;

class RegisterController extends Controller
{
    public function __invoke(RegisterRequest $request): JsonResponse
    {
        $user = new User($request->validatedInput());
        // Role and status are set server-side only; never from input.
        $user->forceFill(['role' => Role::CUSTOMER, 'status' => UserStatus::ACTIVE])->save();
        $user->recordTermsAcceptance();

        event(new Registered($user)); // queues the verification email

        if ($request->hasSession()) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
        }
        AuditLogger::record('auth.registered', $user, $request, [], $user);

        return (new UserResource($user))->response()->setStatusCode(201);
    }
}
