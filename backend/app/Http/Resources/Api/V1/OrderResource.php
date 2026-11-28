<?php

namespace App\Http\Resources\Api\V1;

use App\Models\Order;
use App\Models\Payment;
use App\Services\Payments\PaymentProviderRegistry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Collection;

/**
 * Order payload. `items` are immutable purchase-time snapshots. Bank/manual `instructions` are included ONLY when
 * the resource is built with ->detailed() (order detail, checkout, cancel responses: authenticated + owner scoped).
 *
 * @mixin Order
 */
class OrderResource extends JsonResource
{
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $o = $this->resource;
        $money = fn (?int $a) => $a === null ? null : ['amount' => $a, 'currency' => $o->currency];

        $payments = $o->relationLoaded('payments') ? $o->payments->sortBy('id')->values() : null;
        $latest = $payments?->last();

        return [
            'id' => $o->public_id,
            'number' => $o->number,
            'status' => $o->status->value,
            'payment_status' => $o->payment_status->value,
            'subtotal' => $money($o->subtotal_amount),
            'discount' => $money($o->discount_amount),
            'total' => $money($o->total_amount),
            'coupon_code' => $o->coupon_code_snapshot,
            'created_at' => $o->created_at?->toIso8601String(),
            'fulfilled_at' => $o->fulfilled_at?->toIso8601String(),
            'cancelled_at' => $o->cancelled_at?->toIso8601String(),
            'refunded_at' => $o->refunded_at?->toIso8601String(),
            'items' => $this->whenLoaded('items', fn () => $o->items->map(fn ($i) => [
                'package_name' => $i->package_name,
                'package_type' => $i->package_type->value,
                'quantity' => $i->quantity,
                'unit_price' => $money($i->unit_price_amount),
                'original_unit_price' => $money($i->original_unit_price_amount),
                'line_total' => $money($i->line_total_amount),
                'tests_total' => $i->tests_total,
                'unlimited_tests' => $i->unlimited_tests,
                'validity' => $i->validity_value !== null && $i->validity_unit !== null
                    ? ['value' => $i->validity_value, 'unit' => $i->validity_unit->value] : null,
            ])->values()),
            'payment' => $this->when($payments !== null, fn () => $latest ? $this->paymentArray($o, $latest) : null),
            $this->mergeWhen($this->detailed && $payments !== null, fn () => [
                'payments' => $payments->map(fn (Payment $p) => $this->paymentArray($o, $p))->values()->all(),
                'timeline' => $this->timeline($o, $payments),
            ]),
        ];
    }

    /** @return array<string, mixed> */
    private function paymentArray(Order $o, Payment $p): array
    {
        $out = [
            'id' => $p->public_id,
            'provider' => $p->provider,
            'method' => $p->method,
            'status' => $p->status->value,
            'is_test' => $p->is_test,
            // The reference a customer quotes with a bank transfer is the order number.
            'reference' => $o->number,
            'amount' => ['amount' => $p->amount, 'currency' => $p->currency],
            'paid_at' => $p->paid_at?->toIso8601String(),
            'refunded_at' => $p->refunded_at?->toIso8601String(),
            'created_at' => $p->created_at?->toIso8601String(),
        ];

        if ($this->detailed) {
            $out['failure_reason'] = $p->failure_reason;
            $provider = app(PaymentProviderRegistry::class)->find($p->provider);
            $out['instructions'] = $provider?->instructions($o, $p);
        }

        return $out;
    }

    /**
     * Derived from stored timestamps only (nothing invented), oldest first.
     *
     * @param  Collection<int, Payment>  $payments
     * @return list<array{event: string, at: string}>
     */
    private function timeline(Order $o, $payments): array
    {
        $events = [['order.created', $o->created_at]];
        foreach ($payments as $p) {
            $events[] = ['payment.created', $p->created_at];
            $events[] = ['payment.paid', $p->paid_at];
            $events[] = ['payment.failed', $p->failed_at];
            $events[] = ['payment.refunded', $p->refunded_at];
        }
        $events[] = ['order.fulfilled', $o->fulfilled_at];
        $events[] = ['order.cancelled', $o->cancelled_at];
        $events[] = ['order.refunded', $o->refunded_at];

        $events = array_values(array_filter($events, fn ($e) => $e[1] !== null));
        usort($events, fn ($a, $b) => $a[1] <=> $b[1]);

        return array_map(fn ($e) => ['event' => $e[0], 'at' => $e[1]->toIso8601String()], $events);
    }
}
