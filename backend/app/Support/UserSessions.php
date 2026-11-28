<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Session management over the `sessions` table (database session driver).
 * Raw session ids are never exposed: clients get an HMAC-derived opaque id.
 */
class UserSessions
{
    public static function enabled(): bool
    {
        return config('session.driver') === 'database';
    }

    private static function table()
    {
        return DB::connection(config('session.connection'))->table(config('session.table', 'sessions'));
    }

    public static function opaque(string $rawId): string
    {
        return hash_hmac('sha256', $rawId, 'session-id|'.config('app.key'));
    }

    /** @return list<array{id:string,current:bool,ip_address:?string,user_agent:?string,last_active_at:string}> */
    public static function list(User $user, ?string $currentId): array
    {
        if (! self::enabled()) {
            return [];
        }

        // Expired rows stay in the table until session garbage collection runs; never show them as signed in.
        $activeSince = now()->subMinutes((int) config('session.lifetime'))->getTimestamp();

        return self::table()->where('user_id', $user->id)->where('last_activity', '>=', $activeSince)
            ->orderByDesc('last_activity')->limit(50)
            ->get(['id', 'ip_address', 'user_agent', 'last_activity'])
            ->map(fn ($row) => [
                'id' => self::opaque($row->id),
                'current' => $currentId !== null && hash_equals($row->id, $currentId),
                'ip_address' => $row->ip_address,
                'user_agent' => $row->user_agent ? mb_substr($row->user_agent, 0, 255) : null,
                'last_active_at' => Carbon::createFromTimestamp($row->last_activity)->toIso8601String(),
            ])->all();
    }

    /** Resolve an opaque id to a raw id, only among this user's sessions. */
    public static function resolve(User $user, string $opaqueId): ?string
    {
        if (! self::enabled()) {
            return null;
        }
        foreach (self::table()->where('user_id', $user->id)->pluck('id') as $rawId) {
            if (hash_equals(self::opaque($rawId), $opaqueId)) {
                return $rawId;
            }
        }

        return null;
    }

    public static function delete(User $user, string $rawId): int
    {
        return self::enabled() ? self::table()->where('user_id', $user->id)->where('id', $rawId)->delete() : 0;
    }

    /** Revoke every session of the user except $keepId (null keeps none). */
    public static function revokeOthers(User $user, ?string $keepId): int
    {
        if (! self::enabled()) {
            return 0;
        }
        $q = self::table()->where('user_id', $user->id);
        if ($keepId !== null) {
            $q->where('id', '!=', $keepId);
        }

        return $q->delete();
    }
}
