<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Http\Resources\Api\V1\EntitlementResource;
use App\Http\Resources\Api\V1\OrderResource;
use App\Models\Order;
use App\Models\UserEntitlement;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Order */
class AdminOrderResource extends JsonResource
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
        $base = new OrderResource($o);
        if ($this->detailed) {
            $base->detailed();
        }
        $out = $base->resolve($request) + [
            'user' => $o->relationLoaded('user') ? Fmt::user($o->user) : null,
            'billing_email' => $o->billing_email,
            'cancel_reason' => $o->cancel_reason,
        ];

        if ($this->detailed) {
            $ents = UserEntitlement::query()->whereIn('order_item_id', $o->items->pluck('id'))
                ->with(['orderItem', 'package'])->orderBy('id')->get();
            $out['ip_address'] = $o->ip_address;
            $out['entitlements'] = EntitlementResource::collection($ents)->resolve();
            $paid = $o->payments->first(fn ($p) => $p->status === PaymentStatus::PAID);
            $out['refund'] = [
                'refundable' => $o->status === OrderStatus::CONFIRMED && $paid !== null,
                'tests_consumed' => $ents->contains(fn ($e) => $e->tests_used > 0),
                'amount' => $paid ? Fmt::money($paid->amount, $paid->currency) : null,
            ];
        }

        return $out;
    }
}
