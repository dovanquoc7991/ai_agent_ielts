<?php

namespace App\Http\Resources\Api\V1;

use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Order */
class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $o = $this->resource;
        $money = fn (?int $a) => $a === null ? null : ['amount' => $a, 'currency' => $o->currency];

        return [
            'id' => $o->public_id,
            'status' => $o->status->value,
            'payment_status' => $o->payment_status->value,
            'subtotal' => $money($o->subtotal_amount),
            'discount' => $money($o->discount_amount),
            'total' => $money($o->total_amount),
            'coupon_code' => $o->coupon_code_snapshot,
            'created_at' => $o->created_at?->toIso8601String(),
            'fulfilled_at' => $o->fulfilled_at?->toIso8601String(),
            'cancelled_at' => $o->cancelled_at?->toIso8601String(),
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
        ];
    }
}
