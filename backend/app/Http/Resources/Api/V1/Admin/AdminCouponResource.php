<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Enums\CouponRedemptionStatus;
use App\Models\CouponCode;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin CouponCode */
class AdminCouponResource extends JsonResource
{
    public static function state(CouponCode $c): string
    {
        $now = now();

        return match (true) {
            ! $c->is_active => 'disabled',
            $c->starts_at && $c->starts_at->gt($now) => 'scheduled',
            $c->ends_at && $c->ends_at->lte($now) => 'expired',
            $c->usage_limit_total !== null && $c->times_redeemed >= $c->usage_limit_total => 'exhausted',
            default => 'active',
        };
    }

    public function toArray(Request $request): array
    {
        $c = $this->resource;
        $applied = $c->redemptions()->where('status', CouponRedemptionStatus::APPLIED->value);

        return [
            'id' => $c->id,
            'code' => $c->code,
            'description' => $c->description,
            'discount_type' => $c->discount_type->value,
            'discount_value' => $c->discount_value,
            'max_discount_amount' => $c->max_discount_amount,
            'min_order_amount' => $c->min_order_amount,
            'starts_at' => $c->starts_at?->toIso8601String(),
            'ends_at' => $c->ends_at?->toIso8601String(),
            'usage_limit_total' => $c->usage_limit_total,
            'usage_limit_per_user' => $c->usage_limit_per_user,
            'is_active' => $c->is_active,
            'state' => self::state($c),
            'applies_to_package_ids' => $c->applies_to_package_ids,
            'usage' => [
                'times_redeemed' => $c->times_redeemed,
                'remaining' => $c->usage_limit_total === null ? null : max(0, $c->usage_limit_total - $c->times_redeemed),
                'unique_users' => (clone $applied)->distinct()->count('user_id'),
                'total_discount_amount' => (int) (clone $applied)->sum('discount_amount'),
                'redemptions_total' => $c->redemptions()->count(),
            ],
            'created_at' => $c->created_at?->toIso8601String(),
            'updated_at' => $c->updated_at?->toIso8601String(),
        ];
    }
}
