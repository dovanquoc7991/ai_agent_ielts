<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Enums\OrderStatus;
use App\Http\Resources\Api\V1\EntitlementResource;
use App\Http\Resources\Api\V1\UserResource;
use App\Models\Order;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class AdminUserResource extends JsonResource
{
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $u = $this->resource;
        $out = [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'phone' => $u->phone,
            'role' => $u->role->value,
            'status' => $u->status->value,
            'email_verified' => $u->hasVerifiedEmail(),
            'orders_count' => $this->whenCounted('orders'),
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'created_at' => $u->created_at?->toIso8601String(),
        ];

        if ($this->detailed) {
            $orders = $u->orders()->get(['status', 'total_amount', 'currency', 'payment_status']);
            $byStatus = array_fill_keys(array_column(OrderStatus::cases(), 'value'), 0);
            foreach ($orders as $o) {
                $byStatus[$o->status->value]++;
            }
            $currency = $orders->first()?->currency ?? 'USD';
            $out['locale'] = $u->locale;
            // Date of birth and gender are never exposed to admins (ADR-014).
            $out['avatar_emoji'] = $u->avatar_emoji;
            $out['learning_goals'] = UserResource::learningGoals($u);
            $out['onboarding_completed'] = $u->isOnboarded() || $u->isAdmin();
            $out['orders_summary'] = [
                'count' => $orders->count(),
                'by_status' => $byStatus,
                'total_paid' => Fmt::money((int) $orders->where('status', OrderStatus::CONFIRMED)->sum('total_amount'), $currency),
            ];
            $out['entitlements'] = EntitlementResource::collection(
                $u->entitlements()->with(['orderItem', 'package'])->orderByDesc('id')->limit(50)->get()
            )->resolve();
            $out['recent_orders'] = $u->orders()->latest('id')->limit(5)->get()->map(fn (Order $o) => [
                'id' => $o->public_id, 'number' => $o->number, 'status' => $o->status->value,
                'payment_status' => $o->payment_status->value,
                'total' => Fmt::money($o->total_amount, $o->currency), 'created_at' => $o->created_at?->toIso8601String(),
            ])->all();
        }

        return $out;
    }
}
