<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\Payment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Payment */
class AdminPaymentResource extends JsonResource
{
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $p = $this->resource;
        $out = [
            'id' => $p->public_id,
            'order_id' => $p->relationLoaded('order') ? $p->order?->public_id : null,
            'order_number' => $p->relationLoaded('order') ? $p->order?->number : null,
            'order_status' => $p->relationLoaded('order') ? $p->order?->status->value : null,
            'user' => $p->relationLoaded('user') ? Fmt::user($p->user) : null,
            'provider' => $p->provider,
            'method' => $p->method,
            'status' => $p->status->value,
            'amount' => Fmt::money($p->amount, $p->currency),
            'provider_reference' => $p->provider_reference,
            'is_test' => $p->is_test,
            'failure_reason' => $p->failure_reason,
            'paid_at' => $p->paid_at?->toIso8601String(),
            'failed_at' => $p->failed_at?->toIso8601String(),
            'refunded_at' => $p->refunded_at?->toIso8601String(),
            'created_at' => $p->created_at?->toIso8601String(),
        ];

        if ($this->detailed) {
            $out['confirmed_by'] = $p->relationLoaded('confirmedBy') ? Fmt::user($p->confirmedBy) : null;
            // Event ledger without payloads (no provider data leaves the server).
            $out['events'] = $p->events()->orderBy('id')->get(['type', 'result', 'signature_valid', 'processed_at', 'created_at'])
                ->map(fn ($e) => [
                    'type' => $e->type, 'result' => $e->result, 'signature_valid' => (bool) $e->signature_valid,
                    'processed_at' => $e->processed_at?->toIso8601String(), 'created_at' => $e->created_at?->toIso8601String(),
                ])->all();
        }

        return $out;
    }
}
