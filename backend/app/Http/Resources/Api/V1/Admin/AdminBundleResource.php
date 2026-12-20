<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ExamBundle;
use App\Services\Bundles\BundleAdminService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ExamBundle `admin_stats` comes from BundleAdminService::annotate; `withItems` adds the item list. */
class AdminBundleResource extends JsonResource
{
    public bool $withItems = false;

    public function withItems(): static
    {
        $this->withItems = true;

        return $this;
    }

    public static function thumbnailUrl(?string $path): ?string
    {
        return $path ? url('storage/'.ltrim($path, '/')) : null;
    }

    public function toArray(Request $request): array
    {
        $b = $this->resource;
        $stats = (array) $b->getAttribute('admin_stats');
        $out = [
            'id' => $b->public_id, 'slug' => $b->slug,
            'title_en' => $b->title_en, 'title_vi' => $b->title_vi,
            'description_en' => $b->description_en, 'description_vi' => $b->description_vi,
            'thumbnail_url' => self::thumbnailUrl($b->thumbnail_path),
            'price_amount' => $b->price_amount, 'currency' => $b->currency, 'validity_days' => $b->validity_days,
            'is_trial' => $b->isTrial(), 'status' => $b->status->value, 'position' => $b->position,
            'counts' => $stats['counts'] ?? null, 'learners_active' => $stats['learners_active'] ?? 0,
            'created_at' => $b->created_at?->toIso8601String(), 'updated_at' => $b->updated_at?->toIso8601String(),
        ];
        if ($this->withItems) {
            $out['items'] = app(BundleAdminService::class)->itemPayload($b);
            $out['removed_count'] = $stats['removed_count'] ?? 0;
        }

        return $out;
    }
}
