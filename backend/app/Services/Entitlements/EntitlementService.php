<?php

namespace App\Services\Entitlements;

use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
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

    /**
     * Grant the entitlements of a paid order from the order-item SNAPSHOT. Must be called inside the payment
     * confirmation transaction, behind the orders.fulfilled_at guard. The unique (order_item_id, sequence)
     * constraint is the last line of defence: a duplicate grant throws and rolls the whole transaction back.
     *
     * Stacking (decision #6): quantity credits simply add up (separate rows, remaining tests are summed);
     * time-based entitlements queue: a new one starts when the user's current time-based one expires. All units
     * of ONE order item share the same window (3 x "20 tests, 1 month" = 60 tests for the same month).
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
            if ($expires) {
                $tail = UserEntitlement::query()->where('user_id', $order->user_id)->held($now)
                    ->whereNotNull('expires_at')->max('expires_at');
                if ($tail !== null && ($tailAt = Carbon::parse($tail, 'UTC'))->gt($startsAt)) {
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

    /** Revoke every entitlement of an order (full refund). Returns the number revoked. */
    public function revokeForOrder(Order $order, string $reason): int
    {
        $count = 0;
        $ents = UserEntitlement::query()
            ->whereIn('order_item_id', $order->items()->select('id'))
            ->lockForUpdate()->get();
        foreach ($ents as $e) {
            if (! $e->status->canTransitionTo(EntitlementStatus::REVOKED)) {
                continue;
            }
            $e->forceFill(['status' => EntitlementStatus::REVOKED, 'revoked_at' => now(), 'revoke_reason' => $reason])->save();
            $count++;
        }

        return $count;
    }

    /** True when any entitlement of the order already had tests consumed. */
    public function hasConsumption(Order $order): bool
    {
        return UserEntitlement::query()
            ->whereIn('order_item_id', $order->items()->select('id'))
            ->where('tests_used', '>', 0)->exists();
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
