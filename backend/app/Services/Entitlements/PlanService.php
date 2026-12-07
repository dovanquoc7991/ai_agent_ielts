<?php

namespace App\Services\Entitlements;

use App\Enums\AttemptStatus;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Exceptions\ApiProblemException;
use App\Models\ExamAttempt;
use App\Models\User;
use App\Models\UserEntitlement;
use Illuminate\Support\Carbon;

/**
 * Subscription plan and monthly exam quotas (ADR-018). The plan is the highest tier among the user's usable,
 * non-trial PURCHASE / ADMIN_GRANT entitlements (FREE without one). Usage is read from exam_attempts.counted_at
 * within the calendar month in `exam.quota_timezone`; there is no counter table.
 */
class PlanService
{
    /** Writes may land up to `autosave.grace_seconds` (max 120, ExamConfig) after the deadline; older ones never count. */
    private const MAX_GRACE_SECONDS = 120;

    public function tierFor(User $user, ?Carbon $now = null): PlanTier
    {
        $now = $this->appTime($now);

        // Time-boxed or not, credits are irrelevant to the plan (exams no longer consume them), so the credit
        // condition of scopeUsable is deliberately not applied here.
        $tiers = UserEntitlement::query()
            ->where('user_entitlements.user_id', $user->id)
            ->whereIn('user_entitlements.source', [EntitlementSource::PURCHASE->value, EntitlementSource::ADMIN_GRANT->value])
            ->where('user_entitlements.status', EntitlementStatus::ACTIVE->value)
            ->where(fn ($w) => $w->whereNull('user_entitlements.starts_at')->orWhere('user_entitlements.starts_at', '<=', $now))
            ->where(fn ($w) => $w->whereNull('user_entitlements.expires_at')->orWhere('user_entitlements.expires_at', '>', $now))
            ->excludingTrials()
            // Snapshot tier first; entitlements granted before ADR-018 fall back to the package's current tier.
            ->selectRaw('COALESCE(user_entitlements.tier, (SELECT packages.tier FROM packages WHERE packages.id = user_entitlements.package_id)) as plan_tier')
            ->pluck('plan_tier');

        $best = PlanTier::FREE;
        foreach ($tiers as $value) {
            $tier = PlanTier::tryFrom((string) $value);
            if ($tier !== null && $tier->rank() > $best->rank()) {
                $best = $tier;
            }
        }

        return $best;
    }

    /**
     * Calendar month containing `$now` in the quota timezone, as [start, end) in the application timezone (UTC).
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    public function monthWindow(?Carbon $now = null): array
    {
        $start = ($now ?? now())->copy()->setTimezone($this->timezone())->startOfMonth();
        $end = $start->copy()->addMonthNoOverflow();

        return [$this->appTime($start), $this->appTime($end)];
    }

    /**
     * The user's plan and the quota of every mode this month. `limit` and `remaining` are null for unlimited.
     *
     * @return array{tier: string, resets_at: string, timezone: string, quotas: array<string, array{limit: ?int, used: int, open: int, remaining: ?int}>}
     */
    public function quota(User $user, ?Carbon $now = null): array
    {
        $now = $this->appTime($now);
        $tier = $this->tierFor($user, $now);
        [$start, $end] = $this->monthWindow($now);

        $used = ExamAttempt::query()->where('user_id', $user->id)
            ->where('counted_at', '>=', $start)->where('counted_at', '<', $end)
            ->groupBy('mode')->selectRaw('mode, COUNT(*) as n')->pluck('n', 'mode');
        $open = $this->openQuery($user, $now)->groupBy('mode')->selectRaw('mode, COUNT(*) as n')->pluck('n', 'mode');

        $quotas = [];
        foreach (ExamMode::cases() as $mode) {
            $quotas[$mode->value] = $this->block($this->limit($tier, $mode), (int) ($used[$mode->value] ?? 0), (int) ($open[$mode->value] ?? 0));
        }

        return ['tier' => $tier->value, 'resets_at' => $end->toIso8601String(), 'timezone' => $this->timezone(), 'quotas' => $quotas];
    }

    /**
     * Start check. MUST run inside the transaction that holds the user row lock (AttemptStartService::start): the
     * counts are locking reads, so a start committed by a parallel request is always seen.
     *
     * @throws ApiProblemException 403 quota_exceeded
     */
    public function assertCanStart(User $user, ExamMode $mode, ?Carbon $now = null): void
    {
        $now = $this->appTime($now);
        $tier = $this->tierFor($user, $now);
        $limit = $this->limit($tier, $mode);
        if ($limit === null) {
            return;
        }
        [$start, $end] = $this->monthWindow($now);
        $used = ExamAttempt::query()->where('user_id', $user->id)->where('mode', $mode->value)
            ->where('counted_at', '>=', $start)->where('counted_at', '<', $end)->lockForUpdate()->count();
        $open = $this->openQuery($user, $now)->where('mode', $mode->value)->lockForUpdate()->count();

        if ($used + $open >= $limit) {
            throw new ApiProblemException(403, 'You have reached this month\'s limit for this kind of test on your plan.', 'quota_exceeded', [
                'quota' => ['mode' => $mode->value, 'tier' => $tier->value] + $this->block($limit, $used, $open)
                    + ['resets_at' => $end->toIso8601String(), 'timezone' => $this->timezone()],
                'links' => ['pricing' => '/pricing'],
            ]);
        }
    }

    /** Configured monthly limit; null = unlimited (a missing entry is also unlimited only for PREMIUM, else 0). */
    public function limit(PlanTier $tier, ExamMode $mode): ?int
    {
        $tierQuotas = (array) config('exam.plan_quotas.'.$tier->value, []);
        if (! array_key_exists($mode->value, $tierQuotas)) {
            return $tier === PlanTier::PREMIUM ? null : 0;
        }
        $value = $tierQuotas[$mode->value];

        return $value === null ? null : max(0, (int) $value);
    }

    /** @return array{limit: ?int, used: int, open: int, remaining: ?int} */
    private function block(?int $limit, int $used, int $open): array
    {
        return ['limit' => $limit, 'used' => $used, 'open' => $open, 'remaining' => $limit === null ? null : max(0, $limit - $used - $open)];
    }

    /**
     * IN_PROGRESS attempts not counted yet: they may still count, so they hold a slot. An attempt past its deadline
     * plus the largest possible grace can no longer take a write, so it can never count and is ignored.
     */
    private function openQuery(User $user, Carbon $now)
    {
        return ExamAttempt::query()->where('user_id', $user->id)
            ->where('status', AttemptStatus::IN_PROGRESS->value)->whereNull('counted_at')
            ->where(fn ($w) => $w->whereNull('deadline_at')->orWhere('deadline_at', '>=', $now->copy()->subSeconds(self::MAX_GRACE_SECONDS)));
    }

    private function timezone(): string
    {
        return (string) config('exam.quota_timezone', 'Asia/Ho_Chi_Minh');
    }

    /** Query bindings format a Carbon without converting it, so compare in the application (storage) timezone. */
    private function appTime(?Carbon $time): Carbon
    {
        return ($time ?? now())->copy()->setTimezone((string) config('app.timezone', 'UTC'));
    }
}
