<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\Package;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Package */
class AdminPackageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $p = $this->resource;

        return [
            'id' => $p->id,
            'slug' => $p->slug,
            'name' => $p->name,
            'short_description' => $p->short_description,
            'description' => $p->description,
            'usage_restrictions' => $p->usage_restrictions,
            'type' => $p->type->value,
            'tier' => $p->tier?->value, // PLUS | PREMIUM; null for legacy non-subscription packages (ADR-018)
            'status' => $p->status->value,
            'price' => Fmt::money($p->price_amount, $p->currency),
            'original_price' => Fmt::money($p->original_price_amount, $p->currency),
            'discount_percent' => $p->discountPercent(),
            'tests_total' => $p->tests_total,
            'unlimited_tests' => $p->unlimited_tests,
            'validity' => $p->validity_value !== null && $p->validity_unit !== null
                ? ['value' => $p->validity_value, 'unit' => $p->validity_unit->value] : null,
            'expires_with_duration' => $p->expires_with_duration,
            'is_featured' => $p->is_featured,
            'display_order' => $p->display_order,
            'max_quantity_per_order' => $p->max_quantity_per_order,
            'meta_title' => $p->meta_title,
            'meta_description' => $p->meta_description,
            'features' => $this->whenLoaded('features', fn () => $p->features->map(fn ($f) => [
                'id' => $f->id, 'label' => $f->label, 'feature_key' => $f->feature_key,
                'is_highlight' => $f->is_highlight, 'sort_order' => $f->sort_order,
            ])->values()),
            'order_items_count' => $this->whenCounted('orderItems'),
            'archived_at' => $p->deleted_at?->toIso8601String(),
            'created_at' => $p->created_at?->toIso8601String(),
            'updated_at' => $p->updated_at?->toIso8601String(),
        ];
    }
}
