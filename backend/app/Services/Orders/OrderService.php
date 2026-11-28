<?php

namespace App\Services\Orders;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Exceptions\ApiProblemException;
use App\Models\Order;
use App\Models\User;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class OrderService
{
    public function __construct(private readonly PaymentConfirmationService $confirmation) {}

    /**
     * Customer cancels their OWN pending order (decision #12). Idempotent: an already cancelled order is returned
     * as is. A paid/refunded order cannot be cancelled (409): refunds are admin-only.
     * Ownership is part of the lookup, so another user's order is a plain 404.
     */
    public function cancelOwn(User $user, string $publicId, ?Request $request = null): Order
    {
        $order = Order::query()->where('user_id', $user->id)->where('public_id', $publicId)->firstOrFail();

        DB::transaction(function () use ($order, $user, $request) {
            $locked = Order::query()->whereKey($order->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === OrderStatus::CANCELLED) {
                return; // idempotent
            }
            if ($locked->status !== OrderStatus::PENDING) {
                throw ApiProblemException::conflict('order_not_cancellable', 'Only pending orders can be cancelled.');
            }

            $ctx = new PaymentConfirmationContext(PaymentConfirmationContext::SOURCE_CUSTOMER, actor: $user, request: $request);
            $pending = $locked->payments()->where('status', PaymentStatus::PENDING->value)->get();
            foreach ($pending as $payment) {
                $this->confirmation->cancel($payment, $ctx); // cascades the order to CANCELLED
            }

            $locked->refresh();
            if ($locked->status === OrderStatus::PENDING) {
                // No pending payment left (e.g. only a FAILED one): cancel the order itself.
                $locked->forceFill([
                    'status' => OrderStatus::CANCELLED,
                    'cancelled_at' => now(),
                    'cancel_reason' => 'customer_cancelled',
                ])->save();
                AuditLogger::recordFor('order.cancelled', $locked, $user, ['source' => 'customer'], request: $request);
            }
        });

        return $order->refresh()->load(['items', 'payments']);
    }
}
