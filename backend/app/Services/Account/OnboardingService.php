<?php

namespace App\Services\Account;

use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Saves the onboarding survey (ADR-014). Re-submitting updates the values; the completion time is kept. */
class OnboardingService
{
    /** @param  array<string, mixed>  $data  validated name, nickname and profile fields only */
    public function complete(User $user, array $data, Request $request, ?UploadedFile $avatarImage = null): User
    {
        $first = ! $user->isOnboarded();
        $images = app(AvatarImageService::class);
        $avatar = $images->prepare($user, $data, $avatarImage);
        try {
            DB::transaction(function () use ($user, $avatar, $first, $request) {
                $user->forceFill($avatar['fields']);
                if ($first) {
                    $user->onboarding_completed_at = now();
                }
                $user->save();

                // Personal data (date of birth, gender, goals) is never written to the audit trail.
                AuditLogger::record('user.onboarded', $user, $request, ['first' => $first], $user);
            });
        } catch (Throwable $error) {
            $images->delete($user, $avatar['new_path']);
            throw $error;
        }
        $images->delete($user, $avatar['old_path']);

        return $user;
    }
}
