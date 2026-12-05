<?php

namespace App\Services\Entitlements;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Enums\Skill;
use App\Models\EntitlementFeature;
use App\Models\EntitlementUsage;
use App\Models\Order;
use App\Models\User;
use App\Models\UserEntitlement;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class EntitlementService
{
    public const USAGE_CONSUMED = 'TEST_CONSUMED';

    /** Free trial (PO decision 2026-12-05): attempts per skill and customer, once per account, no expiry. */
    public const TRIAL_ATTEMPTS = 3;

    /** Feature key of a skill's trial. It is distinct from every paid key, so a trial can never satisfy a paid check. */
    public static function trialFeature(Skill $skill): string
    {
        return 'trial_'.strtolower($skill->value);
    }

    /**
     * Grants the user's free trial: one PROMO TEST_CREDITS entitlement of TRIAL_ATTEMPTS per skill, each carrying only
     * its `trial_<skill>` feature. Once per account: any earlier trial row of that skill (whatever its state, rows are
     * never deleted) means it is never granted again. Runs under the user row lock, so the Registered listener and
     * the backfill command cannot both grant. Returns the number of entitlements created.
     */
    public function grantTrials(User $user): int
    {
        return DB::transaction(function () use ($user) {
            User::withTrashed()->whereKey($user->id)->lockForUpdate()->first();
            $created = 0;
            foreach (Skill::cases() as $i => $skill) {
                $key = self::trialFeature($skill);
                $has = UserEntitlement::query()->where('user_id', $user->id)->where('source', EntitlementSource::PROMO->value)
                    ->whereHas('features', fn ($f) => $f->where('feature_key', $key))->exists();
                if ($has) {
                    continue;
                }
                $e = UserEntitlement::create([
                    'user_id' => $user->id, 'sequence' => $i + 1, 'source' => EntitlementSource::PROMO, 'kind' => EntitlementKind::TEST_CREDITS,
                    'status' => EntitlementStatus::ACTIVE, 'tests_total' => self::TRIAL_ATTEMPTS, 'tests_used' => 0, 'is_unlimited_tests' => false,
                    'starts_at' => now(), 'expires_at' => null, 'metadata' => ['trial' => true, 'skill' => $skill->value],
                ]);
                EntitlementFeature::create(['user_entitlement_id' => $e->id, 'feature_key' => $key]);
                $created++;
            }

            return $created;
        });
    }

    /**
     * The user's trial per skill: [SKILL => ['remaining' => int, 'total' => int]]. Remaining is 0 once the row is
     * not usable (revoked, suspended, used up).
     *
     * @return array<string, array{remaining: int, total: int}>
     */
    public function trialsFor(User $user): array
    {
        $out = [];
        $rows = UserEntitlement::query()->where('user_id', $user->id)->where('source', EntitlementSource::PROMO->value)
            ->whereHas('features', fn ($f) => $f->where('feature_key', 'like', 'trial\_%'))->orderBy('id')->get();
        foreach ($rows as $e) {
            $skill = strtoupper((string) ($e->metadata['skill'] ?? ''));
            if (Skill::tryFrom($skill) !== null) {
                $out[$skill] = ['remaining' => $e->isUsable() ? (int) $e->testsRemaining() : 0, 'total' => (int) $e->tests_total];
            }
        }

        return $out;
    }

    /**
     * Grant the entitlements of a paid order from the order-item SNAPSHOT. Must be called inside the payment
     * confirmation transaction, behind the orders.fulfilled_at guard. The unique (order_item_id, sequence)
     * constraint is the last line of defence: a duplicate grant throws and rolls the whole transaction back.
     *
     * Stacking (decision #6, clarified by the product owner 2026-11-29): quantity credits simply add up
     * (separate rows, remaining tests are summed). Only subscriptions (kind TIME_ACCESS: MONTHLY, YEARLY,
     * unlimited + duration) queue, and only behind other TIME_ACCESS entitlements; test packs and hybrids
     * always start immediately. All units of ONE order item share the same window
     * (3 x "20 tests, 1 month" = 60 tests for the same month).
     *
     * @return Collection<int, UserEntitlement>
     */
    public function grantForOrder(Order $order, ?Carbon $now = null): Collection
    {
        $now = ($now ?? now())->copy();
        $order->loadMissing('items');
        $granted = new Collection;

        // Serialise concurrent grants for the same user so time-based entitlements queue instead of overlapping.
        User::withTrashed()->whereKey($order->user_id)->lockForUpdate()->first();

        foreach ($order->items->sortBy('id') as $item) {
            $plan = EntitlementPlan::fromOrderItem($item);
            $expires = (bool) $plan['expires_with_duration'] && ! empty($plan['duration']);

            $startsAt = $now->copy();
            if ($expires && $plan['kind'] === EntitlementKind::TIME_ACCESS->value) {
                $tailAt = $this->subscriptionTail($order->user_id, $now);
                if ($tailAt !== null && $tailAt->gt($startsAt)) {
                    $startsAt = $tailAt;
                }
            }
            $expiresAt = $expires
                ? EntitlementPlan::addDuration($startsAt, (int) $plan['duration']['value'], $plan['duration']['unit'])
                : null;

            for ($seq = 1; $seq <= $item->quantity; $seq++) {
                $e = new UserEntitlement([
                    'user_id' => $order->user_id,
                    'order_item_id' => $item->id,
                    'sequence' => $seq,
                    'package_id' => $item->package_id,
                    'source' => EntitlementSource::PURCHASE,
                    'kind' => $plan['kind'],
                    'status' => EntitlementStatus::ACTIVE,
                    'tests_total' => $plan['unlimited_tests'] ? null : $plan['tests_total'],
                    'tests_used' => 0,
                    'is_unlimited_tests' => (bool) $plan['unlimited_tests'],
                    'starts_at' => $startsAt,
                    'expires_at' => $expiresAt,
                    'metadata' => ['plan_version' => $plan['version'], 'queued' => $startsAt->gt($now)],
                ]);
                $e->save();

                foreach ($plan['feature_keys'] ?? ['*'] as $key) {
                    EntitlementFeature::create(['user_entitlement_id' => $e->id, 'feature_key' => $key]);
                }
                $granted->push($e);
            }
        }

        return $granted;
    }

    /**
     * Revoke every entitlement of an order (full refund). Returns the number revoked. When a subscription is
     * revoked, the user's later queued subscriptions move up so the customer has no gap without access.
     */
    public function revokeForOrder(Order $order, string $reason, ?Carbon $now = null): int
    {
        $now = ($now ?? now())->copy();
        $count = 0;
        $revokedSubscription = false;
        // User lock before entitlement rows, as in grantForOrder (re-entrant when the refund path already holds it).
        User::withTrashed()->whereKey($order->user_id)->lockForUpdate()->first();
        $ents = UserEntitlement::query()
            ->whereIn('order_item_id', $order->items()->select('id'))
            ->lockForUpdate()->get();
        foreach ($ents as $e) {
            if (! $e->status->canTransitionTo(EntitlementStatus::REVOKED)) {
                continue;
            }
            $e->forceFill(['status' => EntitlementStatus::REVOKED, 'revoked_at' => $now, 'revoke_reason' => $reason])->save();
            $revokedSubscription = $revokedSubscription || $e->kind === EntitlementKind::TIME_ACCESS;
            $count++;
        }

        if ($revokedSubscription) {
            $this->rechainSubscriptions($order->user_id, $now);
        }

        return $count;
    }

    /** True when any entitlement of the order already had tests consumed. */
    public function hasConsumption(Order $order): bool
    {
        // Locking read: always sees the latest committed usage, not the transaction's older snapshot.
        return UserEntitlement::query()
            ->whereIn('order_item_id', $order->items()->select('id'))
            ->where('tests_used', '>', 0)->lockForUpdate()->exists();
    }

    /**
     * End of the user's held subscription queue, or null. A LOCKING read on purpose: under MySQL REPEATABLE READ
     * a plain read would use the transaction's snapshot and miss a subscription granted by a concurrent
     * confirmation that has just committed, so both would get the same window.
     */
    private function subscriptionTail(int $userId, Carbon $now): ?Carbon
    {
        $tail = UserEntitlement::query()->where('user_id', $userId)
            ->where('kind', EntitlementKind::TIME_ACCESS->value)
            ->held($now)->whereNotNull('expires_at')
            ->lockForUpdate()->max('expires_at');

        return $tail === null ? null : Carbon::parse($tail, 'UTC');
    }

    /**
     * Move the user's scheduled (not yet started) subscriptions up to close gaps left by a revoked one. Each
     * order item keeps its own duration from the snapshot; entitlements only ever move earlier, never later.
     */
    private function rechainSubscriptions(int $userId, Carbon $now): void
    {
        $base = fn () => UserEntitlement::query()->where('user_id', $userId)
            ->where('kind', EntitlementKind::TIME_ACCESS->value)
            ->held($now)->whereNotNull('expires_at');

        $started = $base()->where(fn ($w) => $w->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->lockForUpdate()->max('expires_at');
        $tail = $started === null ? $now->copy() : Carbon::parse($started, 'UTC')->max($now);

        $scheduled = $base()->where('starts_at', '>', $now)->with('orderItem')
            ->orderBy('starts_at')->orderBy('id')->lockForUpdate()->get()
            ->groupBy('order_item_id');

        foreach ($scheduled as $units) {
            $first = $units->first();
            $plan = $first->orderItem ? EntitlementPlan::fromOrderItem($first->orderItem) : null;
            if (! $plan || empty($plan['duration']) || ! $first->starts_at->gt($tail)) {
                $tail = $first->expires_at->copy()->max($tail);

                continue;
            }
            $startsAt = $tail->copy();
            $expiresAt = EntitlementPlan::addDuration($startsAt, (int) $plan['duration']['value'], $plan['duration']['unit']);
            foreach ($units as $e) {
                $meta = (array) ($e->metadata ?? []);
                $meta['queued'] = $startsAt->gt($now);
                $meta['rechained_at'] = $now->toIso8601String();
                $e->forceFill(['starts_at' => $startsAt, 'expires_at' => $expiresAt, 'metadata' => $meta])->save();
            }
            $tail = $expiresAt;
        }
    }

    public function canAccess(User $user, string $feature = '*', int $cost = 1): bool
    {
        return $this->usableQuery($user, $feature, $cost)->exists();
    }

    /** Best usable entitlement for the feature (decision A7: soonest expiry first, unlimited before credits). */
    public function findUsable(User $user, string $feature = '*', int $cost = 1): ?UserEntitlement
    {
        return $this->usableQuery($user, $feature, $cost)->first();
    }

    /**
     * Atomically consume `$cost` tests. The decrement is ONE guarded UPDATE (tests_used + cost <= tests_total),
     * so concurrent consumers can never overspend, with or without row locks. With an idempotency key, a repeated
     * call returns the entitlement already charged instead of charging twice.
     *
     * @throws EntitlementDeniedException when nothing usable covers the feature
     */
    public function consume(User $user, string $feature = '*', ?string $idempotencyKey = null, ?string $referenceType = null, ?int $referenceId = null, int $cost = 1): UserEntitlement
    {
        if ($cost < 1) {
            throw new \InvalidArgumentException('Cost must be at least 1.');
        }

        return DB::transaction(function () use ($user, $feature, $idempotencyKey, $referenceType, $referenceId, $cost) {
            if ($idempotencyKey !== null) {
                $prior = EntitlementUsage::query()->where('user_id', $user->id)
                    ->where('idempotency_key', $idempotencyKey)->where('feature_key', $feature)->first();
                if ($prior) {
                    return UserEntitlement::findOrFail($prior->user_entitlement_id);
                }
            }

            $now = now();
            $ids = $this->usableQuery($user, $feature, $cost, $now)->pluck('user_entitlements.id');
            foreach ($ids as $id) {
                $affected = UserEntitlement::query()->whereKey($id)
                    ->where('status', EntitlementStatus::ACTIVE->value)
                    ->where(fn ($w) => $w->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
                    ->where(fn ($w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', $now))
                    ->where(fn ($w) => $w->where('is_unlimited_tests', true)->orWhereRaw('tests_used + ? <= tests_total', [$cost]))
                    ->update(['tests_used' => DB::raw('tests_used + '.(int) $cost), 'updated_at' => $now]);

                if ($affected === 1) {
                    EntitlementUsage::create([
                        'user_entitlement_id' => $id,
                        'user_id' => $user->id,
                        'feature_key' => $feature,
                        'usage_type' => self::USAGE_CONSUMED,
                        'quantity' => $cost,
                        'reference_type' => $referenceType,
                        'reference_id' => $referenceId,
                        'idempotency_key' => $idempotencyKey,
                    ]);

                    return UserEntitlement::findOrFail($id);
                }
                // Lost a race for this row (or it just lapsed): try the next candidate.
            }

            throw new EntitlementDeniedException;
        });
    }

    /** Scheduled sweep: flips stored status to EXPIRED / EXHAUSTED (checks never depend on it having run). */
    public function expireDue(?Carbon $now = null): array
    {
        $now ??= now();
        $expired = UserEntitlement::query()->where('status', EntitlementStatus::ACTIVE->value)
            ->whereNotNull('expires_at')->where('expires_at', '<=', $now)
            ->update(['status' => EntitlementStatus::EXPIRED->value, 'updated_at' => $now]);

        $exhausted = UserEntitlement::query()->where('status', EntitlementStatus::ACTIVE->value)
            ->where('is_unlimited_tests', false)->whereNotNull('tests_total')
            ->whereColumn('tests_used', '>=', 'tests_total')
            ->update(['status' => EntitlementStatus::EXHAUSTED->value, 'updated_at' => $now]);

        return ['expired' => $expired, 'exhausted' => $exhausted];
    }

    /** @return Builder<UserEntitlement> */
    private function usableQuery(User $user, string $feature, int $cost, ?Carbon $now = null): Builder
    {
        $now ??= now();

        return UserEntitlement::query()
            ->where('user_entitlements.user_id', $user->id)
            ->usable($now)
            ->where(fn ($w) => $w->where('is_unlimited_tests', true)->orWhereRaw('tests_used + ? <= tests_total', [$cost]))
            // An entitlement without feature rows covers everything (default scope '*', assumption A4).
            ->where(fn (Builder $q) => $q->whereDoesntHave('features')
                ->orWhereHas('features', fn ($f) => $f->whereIn('feature_key', [$feature, '*'])))
            ->orderByRaw('expires_at IS NULL')->orderBy('expires_at')
            ->orderByDesc('is_unlimited_tests')->orderBy('id');
    }
}
