<?php

namespace App\Services\Admin;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Exceptions\ApiProblemException;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class UserAdminService
{
    /** Active admins other than $target (the "is there still somebody able to administer" test). */
    private function otherActiveAdmins(User $target): int
    {
        return User::query()->where('role', Role::ADMIN->value)->where('status', UserStatus::ACTIVE->value)
            ->where('id', '!=', $target->id)->lockForUpdate()->count();
    }

    public function setStatus(User $actor, User $target, UserStatus $status, ?string $reason, ?Request $request = null): User
    {
        return DB::transaction(function () use ($actor, $target, $status, $reason, $request) {
            $target = User::query()->whereKey($target->id)->lockForUpdate()->firstOrFail();
            if ($target->status === $status) {
                return $target; // idempotent, nothing to audit
            }
            if ($status === UserStatus::SUSPENDED) {
                if ($actor->id === $target->id) {
                    throw ApiProblemException::conflict('cannot_suspend_self', 'You cannot suspend your own account.');
                }
                if ($target->isAdmin() && $this->otherActiveAdmins($target) < 1) {
                    throw ApiProblemException::conflict('last_admin', 'The last active administrator cannot be suspended.');
                }
            }

            $before = ['status' => $target->status->value];
            $target->forceFill(['status' => $status])->save(); // status is not mass assignable: explicit only here

            $revoked = 0;
            if ($status === UserStatus::SUSPENDED) {
                $revoked = UserSessions::revokeOthers($target, null);
                // Also end "remember me", so a remember cookie cannot re-create a session on public routes.
                $target->forceFill(['remember_token' => Str::random(60)])->saveQuietly();
            }

            AuditLogger::recordFor(
                $status === UserStatus::SUSPENDED ? 'user.suspended' : 'user.activated',
                $target, $actor,
                ['status' => $status->value, 'reason' => $reason, 'sessions_revoked' => $revoked],
                $before, $request,
            );

            return $target;
        });
    }

    public function setRole(User $actor, User $target, Role $role, ?Request $request = null): User
    {
        return DB::transaction(function () use ($actor, $target, $role, $request) {
            $target = User::query()->whereKey($target->id)->lockForUpdate()->firstOrFail();
            if ($target->role === $role) {
                return $target;
            }
            if ($actor->id === $target->id) {
                throw ApiProblemException::conflict('cannot_change_own_role', 'You cannot change your own role.');
            }
            if ($role === Role::ADMIN) {
                if ($target->status !== UserStatus::ACTIVE || ! $target->hasVerifiedEmail()) {
                    throw ApiProblemException::conflict('role_requires_verified_active', 'Only active users with a verified email can become administrators.');
                }
            } elseif ($this->otherActiveAdmins($target) < 1) {
                throw ApiProblemException::conflict('last_admin', 'The last active administrator cannot be demoted.');
            }

            $before = ['role' => $target->role->value];
            $target->forceFill(['role' => $role])->save();
            AuditLogger::recordFor('user.role_changed', $target, $actor, ['role' => $role->value], $before, $request);

            return $target;
        });
    }
}
