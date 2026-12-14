<?php

namespace App\Services\Entitlements;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Exceptions\ApiProblemException;
use App\Models\ExamAttempt;
use App\Models\Subscription;
use App\Models\User;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Subscription plan and monthly exam quotas (ADR-018). Admins use PREMIUM; other users get the highest tier among
 * their current subscriptions (FREE without one). Monthly exam usage is read from exam_attempts.counted_at within
 * the calendar month in `exam.quota_timezone`; daily hearts are shared across qualifying vocabulary activities.
 */
class PlanService
{
    /** Writes may land up to `autosave.grace_seconds` (max 120, ExamConfig) after the deadline; older ones never count. */
    private const MAX_GRACE_SECONDS = 120;

    private const MAX_DAILY_HEART_USAGE_COUNT = 255;

    public function tierFor(User $user, ?Carbon $now = null): PlanTier
    {
        if ($user->isAdmin()) {
            return PlanTier::PREMIUM;
        }

        $now = $this->appTime($now);

        $best = PlanTier::FREE;
        foreach (Subscription::query()->where('user_id', $user->id)->current($now)->pluck('tier') as $value) {
            $tier = $value instanceof PlanTier ? $value : PlanTier::tryFrom((string) $value);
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

        return [
            'tier' => $tier->value, 'resets_at' => $end->toIso8601String(), 'timezone' => $this->timezone(),
            'quotas' => $quotas, 'hearts' => $this->heartQuota($user, $now),
        ];
    }

    /**
     * The shared daily heart balance. Usage dates are based on server time in the quota timezone.
     *
     * @return array{daily_limit: ?int, used_today: int, remaining: ?int, resets_at: ?string, timezone: string}
     */
    public function heartQuota(User $user, ?CarbonInterface $now = null): array
    {
        $localNow = CarbonImmutable::instance($now ?? CarbonImmutable::now())->setTimezone($this->heartTimezone());
        $date = $localNow->toDateString();
        $tier = $this->tierFor($user, Carbon::instance($localNow));
        $configured = config('vocabulary.hearts.daily_limit.'.$tier->value);
        $limit = $configured === null ? null : max(0, (int) $configured);
        $used = (int) (DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $date)->value('used_count') ?? 0);

        return [
            'daily_limit' => $limit,
            'used_today' => $used,
            'remaining' => $limit === null ? null : max(0, $limit - $used),
            'resets_at' => $limit === null ? null : $localNow->startOfDay()->addDay()->toIso8601String(),
            'timezone' => $this->heartTimezone(),
        ];
    }

    /**
     * Vocabulary practice gate: a learner with no hearts left cannot start or answer anything. Unlimited tiers pass.
     *
     * @throws ApiProblemException 403 hearts_exhausted
     */
    public function assertHasHearts(User $user, ?CarbonInterface $now = null): void
    {
        $quota = $this->heartQuota($user, $now);
        if ($quota['daily_limit'] !== null && $quota['remaining'] === 0) {
            throw new ApiProblemException(403, 'You have no hearts remaining today.', 'hearts_exhausted', ['hearts' => $quota]);
        }
    }

    /**
     * Spend one heart in the caller's answer/review transaction. The user lock serializes all spend types for a user.
     *
     * @return array{daily_limit: ?int, used_today: int, remaining: ?int, resets_at: ?string, timezone: string}
     *
     * @throws ApiProblemException 403 hearts_exhausted
     */
    public function chargeHeart(User $user, ?CarbonInterface $receivedAt = null): array
    {
        User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();

        $localNow = CarbonImmutable::instance($receivedAt ?? CarbonImmutable::now())->setTimezone($this->heartTimezone());
        $date = $localNow->toDateString();
        $quota = $this->heartQuota($user, $localNow);
        // Insert first, then lock: a locking read of a missing row takes a gap lock that can deadlock two users at midnight.
        DB::table('daily_heart_usages')->insertOrIgnore([
            'user_id' => $user->id, 'usage_date' => $date, 'used_count' => 0,
        ]);
        $usage = DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $date)->lockForUpdate()->first();

        $used = (int) $usage->used_count;
        if ($quota['daily_limit'] !== null && $used >= $quota['daily_limit']) {
            // Report the locked count, not the earlier snapshot read.
            $quota['used_today'] = $used;
            $quota['remaining'] = 0;
            throw new ApiProblemException(403, 'You have no hearts remaining today.', 'hearts_exhausted', ['hearts' => $quota]);
        }

        // The shared schema uses an unsigned tiny integer. Unlimited tiers must never be capped by that storage ceiling.
        if ($used < self::MAX_DAILY_HEART_USAGE_COUNT) {
            DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $date)->increment('used_count');
        }

        return $this->heartQuota($user, $localNow);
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

    private function heartTimezone(): string
    {
        return (string) config('vocabulary.hearts.timezone', 'Asia/Ho_Chi_Minh');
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
