<?php

namespace App\Services\Admin;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Exceptions\ApiProblemException;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementService;
use App\Services\Payments\ConfirmationResult;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Admin order actions. Every payment/order state change goes through PaymentConfirmationService. */
class OrderAdminService
{
    public function __construct(
        private readonly PaymentConfirmationService $confirmation,
        private readonly EntitlementService $entitlements,
    ) {}

    /** Cancel a PENDING order (idempotent for CANCELLED). Paid orders must be refunded instead. */
    public function cancel(User $admin, Order $order, ?string $reason, ?Request $request = null): Order
    {
        DB::transaction(function () use ($admin, $order, $reason, $request) {
            $locked = Order::query()->whereKey($order->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === OrderStatus::CANCELLED) {
                return;
            }
            if ($locked->status !== OrderStatus::PENDING) {
                throw ApiProblemException::conflict('order_not_cancellable', 'Only pending orders can be cancelled; refund a paid order instead.');
            }
            $before = ['status' => $locked->status->value, 'payment_status' => $locked->payment_status->value];

            $ctx = new PaymentConfirmationContext(PaymentConfirmationContext::SOURCE_ADMIN, actor: $admin, reason: $reason, request: $request);
            foreach ($locked->payments()->where('status', PaymentStatus::PENDING->value)->get() as $payment) {
                $this->confirmation->cancel($payment, $ctx); // cascades the order to CANCELLED
            }
            $locked->refresh();
            if ($locked->status === OrderStatus::PENDING) {
                // Only a FAILED payment is left: cancel the order itself.
                $locked->forceFill(['status' => OrderStatus::CANCELLED, 'cancelled_at' => now(), 'cancel_reason' => 'admin_cancelled'])->save();
            }
            AuditLogger::recordFor('order.cancelled', $locked, $admin, [
                'status' => $locked->status->value, 'payment_status' => $locked->payment_status->value,
                'source' => 'admin', 'reason' => $reason,
            ], $before, $request);
        });

        return $order->refresh()->load(['items', 'payments', 'user']);
    }

    /**
     * Decision #7. Automatic only for a FULL refund whose tests were not consumed. The admin decision is explicit:
     *  - `amount` below the paid amount (partial) is refused: Phase 1 has no partial-refund state (409 partial_refund_unsupported),
     *  - consumed tests need `allow_consumed = true`, else 409 refund_requires_decision.
     *
     * @return array{order: Order, outcome: string, entitlements_revoked: int}
     */
    public function refund(User $admin, Order $order, ?int $amount, bool $allowConsumed, ?string $reason, ?Request $request = null): array
    {
        $order->refresh();
        if ($order->status === OrderStatus::REFUNDED) {
            return ['order' => $order->load(['items', 'payments', 'user']), 'outcome' => ConfirmationResult::IGNORED, 'entitlements_revoked' => 0]; // idempotent
        }
        $payment = $order->payments()->where('status', PaymentStatus::PAID->value)->first();
        if ($order->status !== OrderStatus::CONFIRMED || ! $payment instanceof Payment) {
            throw ApiProblemException::conflict('order_not_refundable', "The order is {$order->status->value} and has no paid payment to refund.");
        }
        if ($amount !== null && $amount > $payment->amount) {
            throw ValidationException::withMessages(['amount' => ['The refund cannot exceed the paid amount ('.$payment->amount.').']]);
        }

        $revokedBefore = $this->entitlements->hasConsumption($order);
        $result = $this->confirmation->refund($payment, new PaymentConfirmationContext(
            PaymentConfirmationContext::SOURCE_ADMIN,
            actor: $admin,
            reason: $reason,
            refundAmount: $amount,
            allowConsumedRefund: $allowConsumed,
            request: $request,
        ));

        if ($result->outcome === ConfirmationResult::NEEDS_REVIEW) {
            if ($amount !== null && $amount < $payment->amount) {
                throw ApiProblemException::conflict('partial_refund_unsupported', 'Partial refunds are not supported: refund the full amount (access is revoked) or settle the difference outside the platform and keep the order.', ['data' => ['paid_amount' => $payment->amount, 'tests_consumed' => $revokedBefore]]);
            }
            throw ApiProblemException::conflict('refund_requires_decision', 'Tests of this order were already consumed. Resend with allow_consumed=true to revoke the access anyway.', ['data' => ['tests_consumed' => true]]);
        }

        $order = $result->order->load(['items', 'payments', 'user']);
        $revoked = UserEntitlement::query()
            ->whereIn('order_item_id', $order->items->pluck('id'))->where('revoke_reason', 'refund')->count();
        if ($result->applied()) {
            AuditLogger::recordFor('order.refunded', $order, $admin, [
                'status' => OrderStatus::REFUNDED->value, 'reason' => $reason, 'allow_consumed' => $allowConsumed,
                'tests_consumed' => $revokedBefore, 'amount' => $payment->amount, 'currency' => $payment->currency,
            ], ['status' => OrderStatus::CONFIRMED->value], $request);
        }

        return ['order' => $order, 'outcome' => $result->outcome, 'entitlements_revoked' => $revoked];
    }
}
