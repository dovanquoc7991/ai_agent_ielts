<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Throwable;

/**
 * Writes audit_logs rows. Callers must never pass passwords, tokens or session ids in $after/$before.
 * Failures to audit never break the request.
 */
class AuditLogger
{
    public static function record(string $action, ?User $actor = null, ?Request $request = null, array $after = [], ?User $subject = null, array $before = []): void
    {
        try {
            $request ??= request();
            $requestId = $request->attributes->get('request_id');

            AuditLog::create([
                'actor_id' => $actor?->id,
                'actor_role' => $actor?->role?->value,
                'action' => $action,
                'subject_type' => $subject ? 'User' : null,
                'subject_id' => $subject?->id,
                'before' => $before ?: null,
                'after' => $after ?: null,
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent() ? Str::limit($request->userAgent(), 250, '') : null,
                'request_id' => $requestId ? Str::limit((string) $requestId, 36, '') : null,
            ]);
        } catch (Throwable $e) {
            report($e);
        }
    }

    /** Non-reversible reference to an email, so failed logins are correlatable without storing raw input. */
    public static function emailHash(string $email): string
    {
        return substr(hash_hmac('sha256', Str::lower(trim($email)), (string) config('app.key')), 0, 16);
    }
}
