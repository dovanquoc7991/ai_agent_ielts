<?php

namespace App\Http\Resources\Api\V1;

use App\Models\UserEntitlement;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin UserEntitlement */
class EntitlementResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $e = $this->resource;

        return [
            'id' => $e->id,
            'package_name' => $e->orderItem?->package_name ?? $e->package?->name,
            'package_slug' => $e->package?->slug,
            'kind' => $e->kind->value,
            'source' => $e->source->value,
            'state' => $e->effectiveState(),
            'tests_total' => $e->is_unlimited_tests ? null : $e->tests_total,
            'tests_used' => $e->tests_used,
            'tests_remaining' => $e->testsRemaining(),
            'unlimited_tests' => $e->is_unlimited_tests,
            'starts_at' => $e->starts_at?->toIso8601String(),
            'expires_at' => $e->expires_at?->toIso8601String(),
        ];
    }
}
