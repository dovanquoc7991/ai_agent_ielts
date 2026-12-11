<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Http\Resources\Api\V1\UserResource;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class AdminUserResource extends JsonResource
{
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $u = $this->resource;
        $out = [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'phone' => $u->phone,
            'role' => $u->role->value,
            'status' => $u->status->value,
            'email_verified' => $u->hasVerifiedEmail(),
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'created_at' => $u->created_at?->toIso8601String(),
        ];

        if ($this->detailed) {
            $out['locale'] = $u->locale;
            // Date of birth and gender are never exposed to admins (ADR-014).
            $out['avatar_emoji'] = $u->avatar_emoji;
            $out['learning_goals'] = UserResource::learningGoals($u);
            $out['onboarding_completed'] = $u->isOnboarded() || $u->isAdmin();
        }

        return $out;
    }
}
