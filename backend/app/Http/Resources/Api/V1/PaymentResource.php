<?php

namespace App\Http\Resources\Api\V1;

use App\Models\Payment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Payment */
class PaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $p = $this->resource;

        return [
            'id' => $p->public_id,
            'order_id' => $p->relationLoaded('order') ? $p->order?->public_id : null,
            'provider' => $p->provider,
            'method' => $p->method,
            'status' => $p->status->value,
            'amount' => ['amount' => $p->amount, 'currency' => $p->currency],
            'is_test' => $p->is_test,
            'paid_at' => $p->paid_at?->toIso8601String(),
            'created_at' => $p->created_at?->toIso8601String(),
        ];
    }
}
