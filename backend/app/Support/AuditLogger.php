<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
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
                'before' => $before ? self::redact($before) : null,
                'after' => $after ? self::redact($after) : null,
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent() ? Str::limit($request->userAgent(), 250, '') : null,
                'request_id' => $requestId ? Str::limit((string) $requestId, 36, '') : null,
            ]);
        } catch (Throwable $e) {
            report($e);
        }
    }

    /**
     * Audit entry about any model (order, payment, entitlement...). Safe to call inside a transaction: the insert
     * runs in a savepoint, so an audit failure cannot poison the surrounding transaction. With $strict an audit
     * failure is rethrown instead of reported, so the caller's transaction rolls back (use it where the action must
     * not happen without its audit row).
     */
    public static function recordFor(string $action, Model $subject, ?User $actor = null, array $after = [], array $before = [], ?Request $request = null, bool $strict = false): void
    {
        try {
            $request ??= request();
            $requestId = $request->attributes->get('request_id');

            DB::transaction(fn () => AuditLog::create([
                'actor_id' => $actor?->id,
                'actor_role' => $actor?->role?->value,
                'action' => $action,
                'subject_type' => class_basename($subject),
                'subject_id' => $subject->getKey(),
                'before' => $before ? self::redact($before) : null,
                'after' => $after ? self::redact($after) : null,
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent() ? Str::limit($request->userAgent(), 250, '') : null,
                'request_id' => $requestId ? Str::limit((string) $requestId, 36, '') : null,
            ]));
        } catch (Throwable $e) {
            if ($strict) {
                throw $e;
            }
            report($e);
        }
    }

    /** Values of keys that look like secrets are never written to the audit trail (recursive). */
    public static function redact(array $data): array
    {
        foreach ($data as $key => $value) {
            if (is_string($key) && preg_match('/password|secret|token|authorization|api[_-]?key|remember|cookie/i', $key)) {
                $data[$key] = '[redacted]';
            } elseif (is_array($value)) {
                $data[$key] = self::redact($value);
            }
        }

        return $data;
    }

    /** Non-reversible reference to an email, so failed logins are correlatable without storing raw input. */
    public static function emailHash(string $email): string
    {
        return substr(hash_hmac('sha256', Str::lower(trim($email)), (string) config('app.key')), 0, 16);
    }
}
