<?php

namespace App\Http\Resources\Api\V1;

use App\Models\Package;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Package */
class PackageResource extends JsonResource
{
    /** Include long-form fields (detail page only). */
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $p = $this->resource;

        return [
            'id' => $p->id,
            'slug' => $p->slug,
            'name' => $p->name,
            'short_description' => $p->short_description,
            'type' => $p->type->value,
            'tier' => $p->tier?->value, // PLUS | PREMIUM; null for legacy non-subscription packages (ADR-018)
            'price' => ['amount' => $p->price_amount, 'currency' => $p->currency],
            'original_price' => $p->original_price_amount !== null
                ? ['amount' => $p->original_price_amount, 'currency' => $p->currency]
                : null,
            'discount_percent' => $p->discountPercent(),
            'tests_total' => $p->tests_total,
            'unlimited_tests' => $p->unlimited_tests,
            'validity' => $p->validity_value !== null && $p->validity_unit !== null
                ? ['value' => $p->validity_value, 'unit' => $p->validity_unit->value]
                : null,
            'expires_with_duration' => $p->expires_with_duration,
            'is_featured' => $p->is_featured,
            'max_quantity_per_order' => $p->max_quantity_per_order,
            'features' => $this->whenLoaded('features', fn () => $p->features->map(fn ($f) => [
                'label' => $f->label,
                'feature_key' => $f->feature_key,
                'is_highlight' => $f->is_highlight,
            ])->values()),
            $this->mergeWhen($this->detailed, fn () => [
                'description' => $p->description,
                'usage_restrictions' => $p->usage_restrictions,
                'meta_title' => $p->meta_title,
                'meta_description' => $p->meta_description,
                'updated_at' => $p->updated_at?->toIso8601String(),
            ]),
        ];
    }
}
