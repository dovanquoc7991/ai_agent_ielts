<?php

namespace App\Http\Resources\Api\V1;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $u = $this->resource;

        return [
            'id' => $u->id,
            'name' => $u->name,
            'nickname' => $u->nickname,
            'email' => $u->email,
            'phone' => $u->phone,
            'locale' => $u->locale,
            'role' => $u->role->value,
            'email_verified' => $u->hasVerifiedEmail(),
            'email_verified_at' => $u->email_verified_at?->toIso8601String(),
            'created_at' => $u->created_at?->toIso8601String(),
            'avatar_emoji' => $u->avatar_emoji,
            'avatar_id' => $u->avatar_id,
            'avatar_image_url' => $u->avatar_image_path ? route('me.avatar') : null,
            'date_of_birth' => $u->date_of_birth?->toDateString(),
            'gender' => $u->gender?->value,
            'learning_goals' => self::learningGoals($u),
            // Admins are never gated (ADR-014), so the SPA must never show them the survey.
            'onboarding_completed' => $u->isOnboarded() || $u->isAdmin(),
        ];
    }

    /** Shared with the admin user detail (which never exposes date of birth or gender). */
    public static function learningGoals(User $u): array
    {
        return [
            'target_band' => $u->target_band !== null ? (float) $u->target_band : null,
            'exam_date' => $u->exam_date?->toDateString(),
            'study_purpose' => $u->study_purpose?->value,
            'current_level' => $u->current_level?->value,
            'daily_study_minutes' => $u->daily_study_minutes,
            'weekly_study_minutes' => $u->weekly_study_minutes,
            'monthly_study_minutes' => $u->monthly_study_minutes,
        ];
    }
}
