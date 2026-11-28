<?php

namespace App\Services\Payments;

use App\Enums\CouponRedemptionStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\CouponCode;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Services\Entitlements\EntitlementService;
use App\Support\AuditLogger;
use Illuminate\Support\Facades\DB;

/**
 * THE single entry point that changes payment/order state: used by webhooks, the test provider, the admin
 * confirmation endpoint, customer cancellation and (S5) admin refunds. Providers never touch state themselves.
 *
 * Each call runs in ONE DB transaction:
 *   1. lock order, then payment (row locks where the DB supports them),
 *   2. record the provider event in payment_events (unique (provider, event_id): a replay is a no-op),
 *   3. validate the transition with the status enums and re-check amounts,
 *   4. apply payment + order changes, fulfil exactly once (guarded UPDATE on orders.fulfilled_at, backed by
 *      unique (order_item_id, sequence) on entitlements), record the coupon redemption, audit.
 * Any exception rolls everything back: no partial entitlement can survive.
 *
 * Coupon design: NOT reserved at checkout. A redemption row is written when the order is paid (usage limits count
 * paid orders only, decision #13). Validation at checkout/apply time plus the per-user "pending order" check
 * covers abuse; if a limit is nevertheless exceeded at payment time the customer keeps what they paid for and an
 * audit entry `coupon.limit_overshoot` is written for review.
 */
class PaymentConfirmationService
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function confirmPaid(Payment|int $payment, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        return $this->transition($payment, PaymentStatus::PAID, $ctx);
    }

    public function markFailed(Payment|int $payment, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        return $this->transition($payment, PaymentStatus::FAILED, $ctx);
    }

    public function cancel(Payment|int $payment, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        return $this->transition($payment, PaymentStatus::CANCELLED, $ctx);
    }

    public function refund(Payment|int $payment, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        return $this->transition($payment, PaymentStatus::REFUNDED, $ctx);
    }

    public function transition(Payment|int $payment, PaymentStatus $target, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        $paymentId = $payment instanceof Payment ? $payment->id : $payment;

        try {
            return DB::transaction(fn () => $this->run($paymentId, $target, $ctx), 3);
        } catch (PaymentConflictException $e) {
            // Recorded OUTSIDE the rolled-back transaction so the refusal itself is not lost.
            if ($subject = Payment::query()->find($paymentId)) {
                AuditLogger::recordFor('payment.transition_rejected', $subject, $ctx->actor, [
                    'target' => $target->value, 'source' => $ctx->source, 'reason' => $e->apiReason(),
                ], request: $ctx->request);
            }
            throw $e;
        }
    }

    private function run(int $paymentId, PaymentStatus $target, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        // Fixed lock order (order, then payment) so concurrent callers cannot deadlock each other.
        $orderId = Payment::query()->whereKey($paymentId)->value('order_id');
        abort_if($orderId === null, 404, 'Payment not found.');
        $order = Order::query()->whereKey($orderId)->lockForUpdate()->firstOrFail();
        $payment = Payment::query()->whereKey($paymentId)->lockForUpdate()->firstOrFail();

        // Event ledger: a repeated (provider, event_id) inserts nothing and is a pure no-op.
        if ($ctx->eventId !== null) {
            $inserted = DB::table('payment_events')->insertOrIgnore([
                'provider' => $payment->provider,
                'event_id' => $ctx->eventId,
                'payment_id' => $payment->id,
                'type' => 'payment.'.strtolower($target->value),
                'payload' => json_encode($ctx->payload ?: new \stdClass),
                'signature_valid' => $ctx->signatureValid,
                'created_at' => now(),
            ]);
            if ($inserted === 0) {
                return new ConfirmationResult(ConfirmationResult::DUPLICATE, $payment, $order);
            }
        }

        $from = $payment->status;
        if ($from === $target) {
            return $this->finish($ctx, $payment, $order, ConfirmationResult::IGNORED); // same state again: idempotent
        }
        if (! $from->canTransitionTo($target)) {
            throw PaymentConflictException::invalidTransition($from->value, $target->value);
        }

        return match ($target) {
            PaymentStatus::PAID => $this->applyPaid($payment, $order, $ctx),
            PaymentStatus::FAILED => $this->applyFailed($payment, $order, $ctx),
            PaymentStatus::CANCELLED => $this->applyCancelled($payment, $order, $ctx),
            PaymentStatus::REFUNDED => $this->applyRefunded($payment, $order, $ctx),
            PaymentStatus::PENDING => throw PaymentConflictException::invalidTransition($from->value, $target->value),
        };
    }

    private function applyPaid(Payment $payment, Order $order, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        if ($order->status !== OrderStatus::PENDING) {
            throw PaymentConflictException::because('order_not_pending', "The order is {$order->status->value} and cannot be paid.");
        }
        if (Payment::query()->where('order_id', $order->id)->where('status', PaymentStatus::PAID->value)->where('id', '!=', $payment->id)->exists()) {
            throw PaymentConflictException::because('order_already_paid', 'The order already has a confirmed payment.');
        }
        if ($payment->amount !== $order->total_amount || $payment->currency !== $order->currency) {
            throw PaymentConflictException::because('amount_mismatch', 'The payment does not match the order total.');
        }
        if ($ctx->amount !== null && $ctx->amount !== $payment->amount) {
            throw PaymentConflictException::because('amount_mismatch', 'The confirmed amount does not match the payment.', 422);
        }
        if ($ctx->currency !== null && strtoupper($ctx->currency) !== $payment->currency) {
            throw PaymentConflictException::because('amount_mismatch', 'The confirmed currency does not match the payment.', 422);
        }
        $this->assertReferenceFree($payment, $ctx);

        $now = now();
        $payment->forceFill([
            'status' => PaymentStatus::PAID,
            'paid_at' => $now,
            'failure_reason' => null,
            'provider_reference' => $payment->provider_reference ?? $ctx->providerReference,
            'confirmed_by' => $ctx->actor?->isAdmin() ? $ctx->actor->id : $payment->confirmed_by,
            'raw_payload' => $this->mergePayload($payment, $ctx),
        ])->save();

        // Fulfilment guard: exactly ONE caller can flip fulfilled_at from NULL (atomic even without row locks).
        $won = Order::query()->whereKey($order->id)->whereNull('fulfilled_at')->update([
            'status' => OrderStatus::CONFIRMED->value,
            'payment_status' => PaymentStatus::PAID->value,
            'fulfilled_at' => $now,
            'updated_at' => $now,
        ]) === 1;

        if (! $won) {
            // Fulfilled by someone else although the order was PENDING with no other paid payment: refuse and
            // roll back instead of marking a second payment PAID.
            throw PaymentConflictException::because('already_fulfilled', 'This order has already been fulfilled.');
        }
        $granted = $this->entitlements->grantForOrder($order->refresh(), $now)->count();
        $this->recordCouponRedemption($order, $ctx);
        $order->refresh();

        AuditLogger::recordFor('payment.confirmed', $payment, $ctx->actor, [
            'source' => $ctx->source, 'order_id' => $order->public_id, 'amount' => $payment->amount,
            'currency' => $payment->currency, 'event_id' => $ctx->eventId, 'entitlements_granted' => $granted,
            'is_test' => $payment->is_test,
        ], ['status' => PaymentStatus::PENDING->value], $ctx->request);

        return $this->finish($ctx, $payment, $order, ConfirmationResult::PROCESSED, $granted);
    }

    private function applyFailed(Payment $payment, Order $order, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        if ($order->status !== OrderStatus::PENDING) {
            throw PaymentConflictException::because('order_not_pending', "The order is {$order->status->value}.");
        }
        $payment->forceFill([
            'status' => PaymentStatus::FAILED,
            'failed_at' => now(),
            'failure_reason' => $ctx->reason ? mb_substr($ctx->reason, 0, 255) : null,
            'raw_payload' => $this->mergePayload($payment, $ctx),
        ])->save();
        $this->syncOrderPaymentStatus($order, PaymentStatus::FAILED); // order stays PENDING: the customer may retry

        AuditLogger::recordFor('payment.failed', $payment, $ctx->actor, [
            'source' => $ctx->source, 'order_id' => $order->public_id, 'event_id' => $ctx->eventId,
        ], ['status' => PaymentStatus::PENDING->value], $ctx->request);

        return $this->finish($ctx, $payment, $order->refresh(), ConfirmationResult::PROCESSED);
    }

    private function applyCancelled(Payment $payment, Order $order, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        if ($order->status !== OrderStatus::PENDING) {
            throw PaymentConflictException::because('order_not_pending', "The order is {$order->status->value}.");
        }
        $now = now();
        $payment->forceFill([
            'status' => PaymentStatus::CANCELLED,
            'failure_reason' => $ctx->reason ? mb_substr($ctx->reason, 0, 255) : $payment->failure_reason,
            'raw_payload' => $this->mergePayload($payment, $ctx),
        ])->save();

        // A cancelled payment ends the order too (there is no retry flow in Phase 1): PENDING -> CANCELLED.
        $order->forceFill([
            'status' => OrderStatus::CANCELLED,
            'payment_status' => PaymentStatus::CANCELLED,
            'cancelled_at' => $now,
            'cancel_reason' => match ($ctx->source) {
                PaymentConfirmationContext::SOURCE_CUSTOMER => 'customer_cancelled',
                PaymentConfirmationContext::SOURCE_ADMIN => 'admin_cancelled',
                default => 'payment_cancelled',
            },
        ])->save();

        AuditLogger::recordFor('payment.cancelled', $payment, $ctx->actor, [
            'source' => $ctx->source, 'order_id' => $order->public_id, 'event_id' => $ctx->eventId,
        ], ['status' => PaymentStatus::PENDING->value], $ctx->request);

        return $this->finish($ctx, $payment, $order->refresh(), ConfirmationResult::PROCESSED);
    }

    private function applyRefunded(Payment $payment, Order $order, PaymentConfirmationContext $ctx): ConfirmationResult
    {
        if ($order->status !== OrderStatus::CONFIRMED || ! $order->status->canTransitionTo(OrderStatus::REFUNDED)) {
            throw PaymentConflictException::because('order_not_refundable', "The order is {$order->status->value} and cannot be refunded.");
        }

        // Lock order order -> payment -> user -> entitlements, the same as a grant, so a refund and a concurrent
        // confirmation for the same user cannot deadlock (hasConsumption below already locks entitlement rows).
        User::withTrashed()->whereKey($order->user_id)->lockForUpdate()->first();

        // Decision #7: only a FULL refund of untouched entitlements is automatic. Anything else needs an admin.
        $partial = $ctx->refundAmount !== null && $ctx->refundAmount < $payment->amount;
        $consumed = $this->entitlements->hasConsumption($order);
        if ($partial || ($consumed && ! $ctx->allowConsumedRefund)) {
            AuditLogger::recordFor('payment.refund_needs_review', $payment, $ctx->actor, [
                'source' => $ctx->source, 'order_id' => $order->public_id, 'event_id' => $ctx->eventId,
                'partial' => $partial, 'tests_consumed' => $consumed, 'refund_amount' => $ctx->refundAmount,
            ], request: $ctx->request);

            return $this->finish($ctx, $payment, $order, ConfirmationResult::NEEDS_REVIEW);
        }

        $now = now();
        $payment->forceFill([
            'status' => PaymentStatus::REFUNDED,
            'refunded_at' => $now,
            'raw_payload' => $this->mergePayload($payment, $ctx),
        ])->save();
        $order->forceFill([
            'status' => OrderStatus::REFUNDED,
            'payment_status' => PaymentStatus::REFUNDED,
            'refunded_at' => $now,
        ])->save();

        $revoked = $this->entitlements->revokeForOrder($order, 'refund', $now);
        $this->releaseCouponRedemption($order);

        AuditLogger::recordFor('payment.refunded', $payment, $ctx->actor, [
            'source' => $ctx->source, 'order_id' => $order->public_id, 'event_id' => $ctx->eventId,
            'entitlements_revoked' => $revoked, 'tests_consumed' => $consumed,
        ], ['status' => PaymentStatus::PAID->value], $ctx->request);

        return $this->finish($ctx, $payment, $order->refresh(), ConfirmationResult::PROCESSED);
    }

    /** Roll the payment status up to the order (validated by the shared status machine). */
    private function syncOrderPaymentStatus(Order $order, PaymentStatus $to): void
    {
        if ($order->payment_status === $to) {
            return;
        }
        if (! $order->payment_status->canTransitionTo($to)) {
            throw PaymentConflictException::invalidTransition($order->payment_status->value, $to->value);
        }
        $order->forceFill(['payment_status' => $to])->save();
    }

    private function assertReferenceFree(Payment $payment, PaymentConfirmationContext $ctx): void
    {
        $ref = $ctx->providerReference;
        if ($ref === null || $ref === '') {
            return;
        }
        if ($payment->provider_reference !== null && $payment->provider_reference !== $ref) {
            throw PaymentConflictException::because('reference_mismatch', 'The provider reference does not match this payment.');
        }
        if ($payment->provider_reference === null && Payment::query()->where('provider', $payment->provider)
            ->where('provider_reference', $ref)->where('id', '!=', $payment->id)->exists()) {
            throw PaymentConflictException::because('reference_in_use', 'That provider reference belongs to another payment.');
        }
    }

    /** @return array<string, mixed> */
    private function mergePayload(Payment $payment, PaymentConfirmationContext $ctx): array
    {
        $raw = $payment->raw_payload ?? [];
        $raw['last_event'] = array_filter([
            'source' => $ctx->source, 'event_id' => $ctx->eventId, 'at' => now()->toIso8601String(),
            'note' => $ctx->reason ? mb_substr($ctx->reason, 0, 500) : null,
        ]);

        return $raw;
    }

    private function recordCouponRedemption(Order $order, PaymentConfirmationContext $ctx): void
    {
        if (! $order->coupon_code_id) {
            return;
        }
        $coupon = CouponCode::withTrashed()->whereKey($order->coupon_code_id)->lockForUpdate()->first();
        if (! $coupon) {
            return;
        }
        if (CouponRedemption::query()->where('order_id', $order->id)->where('coupon_code_id', $coupon->id)->exists()) {
            return;
        }

        CouponRedemption::create([
            'coupon_code_id' => $coupon->id,
            'user_id' => $order->user_id,
            'order_id' => $order->id,
            'discount_amount' => $order->discount_amount,
            'redeemed_at' => now(),
            'status' => CouponRedemptionStatus::APPLIED,
        ]);
        CouponCode::withTrashed()->whereKey($coupon->id)->increment('times_redeemed');

        // Locking reads: a plain count would use this transaction's older snapshot and miss a redemption that a
        // concurrent confirmation of the same coupon has just committed.
        $applied = CouponRedemption::query()->where('coupon_code_id', $coupon->id)->where('status', CouponRedemptionStatus::APPLIED->value);
        $overTotal = $coupon->usage_limit_total !== null && (clone $applied)->lockForUpdate()->count() > $coupon->usage_limit_total;
        $overUser = (clone $applied)->where('user_id', $order->user_id)->lockForUpdate()->count() > ($coupon->usage_limit_per_user ?? 1);
        if ($overTotal || $overUser) {
            AuditLogger::recordFor('coupon.limit_overshoot', $order, null, [
                'coupon' => $coupon->code, 'total_limit_exceeded' => $overTotal, 'per_user_limit_exceeded' => $overUser,
            ], request: $ctx->request);
        }
    }

    private function releaseCouponRedemption(Order $order): void
    {
        $redemptions = CouponRedemption::query()->where('order_id', $order->id)
            ->where('status', CouponRedemptionStatus::APPLIED->value)->lockForUpdate()->get();
        foreach ($redemptions as $r) {
            $r->forceFill(['status' => CouponRedemptionStatus::RELEASED])->save();
            CouponCode::withTrashed()->whereKey($r->coupon_code_id)->where('times_redeemed', '>', 0)->decrement('times_redeemed');
        }
    }

    private function finish(PaymentConfirmationContext $ctx, Payment $payment, Order $order, string $outcome, int $granted = 0): ConfirmationResult
    {
        if ($ctx->eventId !== null) {
            DB::table('payment_events')->where('provider', $payment->provider)->where('event_id', $ctx->eventId)
                ->update(['processed_at' => now(), 'result' => $outcome]);
        }

        return new ConfirmationResult($outcome, $payment->refresh(), $order, $granted);
    }
}
