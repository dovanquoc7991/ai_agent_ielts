<?php

namespace App\Services\Entitlements;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Exceptions\ApiProblemException;
use App\Models\ExamAttempt;
use App\Models\Subscription;
use App\Models\User;
use App\Services\Games\GameWordPool;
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

        $used = ExamAttempt::query()->where('user_id', $user->id)->whereNull('bundle_grant_id') // bundle attempts never count (ADR-023)
            ->where('counted_at', '>=', $start)->where('counted_at', '<', $end)
            ->groupBy('mode')->selectRaw('mode, COUNT(*) as n')->pluck('n', 'mode');
        $open = $this->openQuery($user, $now)->groupBy('mode')->selectRaw('mode, COUNT(*) as n')->pluck('n', 'mode');

        $quotas = [];
        foreach (ExamMode::cases() as $mode) {
            $quotas[$mode->value] = $this->block($this->limit($tier, $mode), (int) ($used[$mode->value] ?? 0), (int) ($open[$mode->value] ?? 0));
        }

        return [
            'tier' => $tier->value, 'resets_at' => $end->toIso8601String(), 'timezone' => $this->timezone(),
            'quotas' => $quotas, 'hearts' => $this->hearts($user, $now),
        ];
    }

    /**
     * The shared daily heart balance. Usage dates are based on server time in the quota timezone. Pure read: time
     * regeneration (HRT-07) is computed here and only written by chargeHeart / restoreHeart.
     *
     * @return array{daily_limit: ?int, used_today: int, remaining: ?int, resets_at: ?string, timezone: string, next_heart_at: ?string, regen_minutes: ?int}
     */
    public function heartQuota(User $user, ?CarbonInterface $now = null): array
    {
        $localNow = CarbonImmutable::instance($now ?? CarbonImmutable::now())->setTimezone($this->heartTimezone());
        $tier = $this->tierFor($user, Carbon::instance($localNow));
        $row = DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $localNow->toDateString())->first();

        return $this->heartsFrom($row, $this->heartLimit($tier), $localNow);
    }

    /** heartQuota plus the restore block (HRT-01..05); this is the `hearts` object of /me/plan. */
    public function hearts(User $user, ?CarbonInterface $now = null): array
    {
        $hearts = $this->heartQuota($user, $now);
        if ($hearts['daily_limit'] === null) {
            return $hearts + ['restore' => null];
        }
        $cfg = (array) config('vocabulary.hearts.restore');
        $restored = $this->restoredToday($user, $now);
        $eligible = $hearts['remaining'] < $hearts['daily_limit'] && $restored < (int) $cfg['daily_cap']
            && app(GameWordPool::class)->mistakeWordCount($user) >= (int) $cfg['min_mistakes'];

        return $hearts + ['restore' => [
            'eligible' => $eligible, 'restored_today' => $restored, 'restore_cap' => (int) $cfg['daily_cap'],
            'items' => (int) $cfg['items'], 'need_correct' => self::needCorrect((int) $cfg['items']),
        ]];
    }

    public static function needCorrect(int $items): int
    {
        return (int) ceil($items * (int) config('vocabulary.hearts.restore.pass_pct', 80) / 100);
    }

    public function restoredToday(User $user, ?CarbonInterface $now = null): int
    {
        $date = CarbonImmutable::instance($now ?? CarbonImmutable::now())->setTimezone($this->heartTimezone())->toDateString();

        return (int) (DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $date)->value('restored_count') ?? 0);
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
     * Time regeneration earned so far is written first; a charge on a full balance starts the regeneration timer.
     *
     * @return array<string, mixed> heartQuota after the charge
     *
     * @throws ApiProblemException 403 hearts_exhausted
     */
    public function chargeHeart(User $user, ?CarbonInterface $receivedAt = null): array
    {
        User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();

        $localNow = CarbonImmutable::instance($receivedAt ?? CarbonImmutable::now())->setTimezone($this->heartTimezone());
        $limit = $this->heartLimit($this->tierFor($user, Carbon::instance($localNow)));
        $usage = $this->lockedUsage($user, $localNow);

        $before = $this->heartsFrom($usage, $limit, $localNow);
        if ($limit !== null && $before['remaining'] === 0) {
            throw new ApiProblemException(403, 'You have no hearts remaining today.', 'hearts_exhausted', ['hearts' => $before]);
        }

        $update = $this->materialised($usage, $localNow);
        $wasFull = $update['deficit'] === 0;
        unset($update['deficit']);
        // The shared schema uses an unsigned tiny integer. Unlimited tiers must never be capped by that storage ceiling.
        if ((int) $usage->used_count < self::MAX_DAILY_HEART_USAGE_COUNT) {
            $update['used_count'] = (int) $usage->used_count + 1;
        }
        if ($wasFull && $limit !== null) {
            $update['regen_anchor_at'] = $localNow->setTimezone($this->storageTimezone())->format('Y-m-d H:i:s');
        }
        if ($update !== []) {
            DB::table('daily_heart_usages')->where('id', $usage->id)->update($update);
        }

        return $this->heartQuota($user, $localNow);
    }

    /**
     * Give one heart back for a passed restore session (HRT-04/05). Call inside a transaction. Awards nothing when the
     * balance is full or today's cap is used up.
     *
     * @return bool whether a heart was awarded
     */
    public function restoreHeart(User $user, ?CarbonInterface $now = null): bool
    {
        User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();

        $localNow = CarbonImmutable::instance($now ?? CarbonImmutable::now())->setTimezone($this->heartTimezone());
        if ($this->heartLimit($this->tierFor($user, Carbon::instance($localNow))) === null) {
            return false;
        }
        $usage = $this->lockedUsage($user, $localNow);
        $update = $this->materialised($usage, $localNow);
        $deficit = $update['deficit'];
        unset($update['deficit']);
        $awarded = $deficit > 0 && (int) $usage->restored_count < (int) config('vocabulary.hearts.restore.daily_cap');
        if ($awarded) {
            $update['restored_count'] = (int) $usage->restored_count + 1;
            if ($deficit === 1) {
                $update['regen_anchor_at'] = null;
            }
        }
        if ($update !== []) { // an empty UPDATE is invalid SQL (new local day, nothing to materialise)
            DB::table('daily_heart_usages')->where('id', $usage->id)->update($update);
        }

        return $awarded;
    }

    /** Insert first, then lock: a locking read of a missing row takes a gap lock that can deadlock two users at midnight. */
    private function lockedUsage(User $user, CarbonImmutable $localNow): object
    {
        $date = $localNow->toDateString();
        DB::table('daily_heart_usages')->insertOrIgnore(['user_id' => $user->id, 'usage_date' => $date, 'used_count' => 0]);

        return DB::table('daily_heart_usages')->where('user_id', $user->id)->where('usage_date', $date)->lockForUpdate()->first();
    }

    private function heartLimit(PlanTier $tier): ?int
    {
        $configured = config('vocabulary.hearts.daily_limit.'.$tier->value);

        return $configured === null ? null : max(0, (int) $configured);
    }

    private function regenStep(): int
    {
        return max(1, (int) config('vocabulary.hearts.regen_minutes', 60)) * 60;
    }

    private function storageTimezone(): string
    {
        return (string) config('app.timezone', 'UTC');
    }

    /**
     * Regeneration state of a usage row at `$now`: [deficit before, hearts regained since the anchor (not yet written), anchor].
     *
     * @return array{0: int, 1: int, 2: ?CarbonImmutable}
     */
    private function regenState(?object $row, CarbonImmutable $now): array
    {
        if ($row === null) {
            return [0, 0, null];
        }
        $deficit = max(0, (int) $row->used_count - (int) ($row->restored_count ?? 0) - (int) ($row->regen_count ?? 0));
        $anchor = ($row->regen_anchor_at ?? null) ? CarbonImmutable::parse($row->regen_anchor_at, $this->storageTimezone()) : null;
        $extra = $deficit > 0 && $anchor !== null ? min($deficit, intdiv(max(0, $now->getTimestamp() - $anchor->getTimestamp()), $this->regenStep())) : 0;

        return [$deficit, $extra, $anchor];
    }

    /**
     * Column updates that write the regeneration earned so far, plus the deficit before it (`deficit`).
     *
     * @return array<string, mixed>
     */
    private function materialised(object $row, CarbonImmutable $now): array
    {
        [$deficit, $extra, $anchor] = $this->regenState($row, $now);
        if ($extra === 0) {
            return ['deficit' => $deficit];
        }

        return [
            'deficit' => $deficit - $extra, 'regen_count' => (int) $row->regen_count + $extra,
            'regen_anchor_at' => $deficit - $extra > 0 ? $anchor->addSeconds($extra * $this->regenStep())->setTimezone($this->storageTimezone())->format('Y-m-d H:i:s') : null,
        ];
    }

    /** @return array<string, mixed> */
    private function heartsFrom(?object $row, ?int $limit, CarbonImmutable $localNow): array
    {
        [$deficit, $extra, $anchor] = $this->regenState($row, $localNow);
        $effective = $deficit - $extra;
        $next = $limit !== null && $effective > 0 && $anchor !== null ? $anchor->addSeconds(($extra + 1) * $this->regenStep())->setTimezone($this->heartTimezone()) : null;

        return [
            'daily_limit' => $limit,
            'used_today' => (int) ($row->used_count ?? 0),
            'remaining' => $limit === null ? null : max(0, $limit - $effective),
            'resets_at' => $limit === null ? null : $localNow->startOfDay()->addDay()->toIso8601String(),
            'timezone' => $this->heartTimezone(),
            'next_heart_at' => $next?->toIso8601String(),
            'regen_minutes' => $limit === null ? null : $this->regenStep() / 60,
        ];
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
        $used = ExamAttempt::query()->where('user_id', $user->id)->whereNull('bundle_grant_id')->where('mode', $mode->value)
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
        return ExamAttempt::query()->where('user_id', $user->id)->whereNull('bundle_grant_id')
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
