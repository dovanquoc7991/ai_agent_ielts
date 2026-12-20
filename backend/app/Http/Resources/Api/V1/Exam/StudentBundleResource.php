<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Http\Resources\Api\V1\Admin\AdminBundleGrantResource;
use App\Http\Resources\Api\V1\Admin\AdminBundleResource;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Services\Exams\ExamAdminService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Shop card of a bundle; `shop` / `shop_items` come from BundleAccessService::annotate. @mixin ExamBundle */
class StudentBundleResource extends JsonResource
{
    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    /** Fields shared with the "my bundles" summary. */
    public static function summary(ExamBundle $b): array
    {
        return [
            'id' => $b->public_id, 'slug' => $b->slug, 'title_en' => $b->title_en, 'title_vi' => $b->title_vi,
            'thumbnail_url' => AdminBundleResource::thumbnailUrl($b->thumbnail_path),
            'price_amount' => $b->price_amount, 'currency' => $b->currency, 'validity_days' => $b->validity_days, 'is_trial' => $b->isTrial(),
        ];
    }

    public static function grant(ExamBundleGrant $g): array
    {
        return [
            'grant_id' => $g->id, 'source' => $g->source->value, 'status' => AdminBundleGrantResource::status($g),
            'starts_at' => $g->starts_at->toIso8601String(), 'expires_at' => $g->expires_at->toIso8601String(),
            'revoked_at' => $g->revoked_at?->toIso8601String(), 'tests_count' => (int) $g->getAttribute('tests_count'),
            'bundle' => self::summary($g->bundle),
        ];
    }

    public function toArray(Request $request): array
    {
        $b = $this->resource;
        $shop = (array) $b->getAttribute('shop');
        $out = self::summary($b) + [
            'description_en' => $b->description_en, 'description_vi' => $b->description_vi,
            'tests_count' => $shop['tests_count'] ?? 0, 'counts' => $shop['counts'] ?? null,
            'sample_titles' => $shop['sample_titles'] ?? [],
            'owned' => $shop['owned'] ?? false, 'expires_at' => $shop['expires_at'] ?? null,
            'can_claim_trial' => $shop['can_claim_trial'] ?? false,
        ];
        if ($this->detailed) {
            $rows = collect((array) $b->getAttribute('shop_items'));
            $out['items'] = $rows->map(fn ($r) => [
                'exam_set_id' => $r->public_id, 'slug' => $r->slug, 'title' => $r->title, 'kind' => $r->kind, 'skill' => $r->skill,
                'part_number' => $r->kind === 'PART_TEST' ? ExamAdminService::partNumber($r->part_label) : null,
            ])->values()->all();
        }

        return $out;
    }
}
