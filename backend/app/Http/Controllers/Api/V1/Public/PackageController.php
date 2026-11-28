<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ListPackagesRequest;
use App\Http\Resources\Api\V1\PackageResource;
use App\Models\Package;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PackageController extends Controller
{
    public function index(ListPackagesRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();

        $query = Package::query()->public()->with('features');

        if (isset($v['type'])) {
            $query->where('type', $v['type']);
        }
        if (isset($v['validity_unit'])) {
            $query->where('validity_unit', $v['validity_unit']);
        }
        if (isset($v['validity_value'])) {
            $query->where('validity_value', $v['validity_value']);
        }
        if (array_key_exists('unlimited', $v)) {
            $query->where('unlimited_tests', $request->boolean('unlimited'));
        }
        if (isset($v['tests_min'])) {
            $query->where('tests_total', '>=', $v['tests_min']);
        }
        if (isset($v['tests_max'])) {
            $query->where('tests_total', '<=', $v['tests_max']);
        }
        if (array_key_exists('featured', $v) && $request->boolean('featured')) {
            $query->where('is_featured', true);
        }
        if (isset($v['q']) && trim($v['q']) !== '') {
            $term = '%'.addcslashes(trim($v['q']), '%_\\').'%';
            $query->where(fn (Builder $q) => $q
                ->where('name', 'like', $term)
                ->orWhere('short_description', 'like', $term));
        }

        match ($v['sort'] ?? 'display_order') {
            'price_asc' => $query->orderBy('price_amount')->orderBy('display_order'),
            'price_desc' => $query->orderByDesc('price_amount')->orderBy('display_order'),
            'newest' => $query->orderByDesc('created_at')->orderByDesc('id'),
            // Popularity = number of paid orders containing the package; fallback display order.
            'popularity' => $query
                ->withCount(['orderItems as paid_orders_count' => fn (Builder $q) => $q
                    ->whereHas('order', fn (Builder $o) => $o->where('payment_status', 'PAID'))])
                ->orderByDesc('paid_orders_count')->orderBy('display_order'),
            default => $query->orderBy('display_order'),
        };
        $query->orderBy('id');

        return PackageResource::collection($query->paginate($v['per_page'] ?? 12)->withQueryString());
    }

    public function show(string $slug): PackageResource
    {
        $package = Package::query()->public()->where('slug', $slug)->with('features')->firstOrFail();

        $related = Package::query()->public()
            ->where('id', '!=', $package->id)
            ->where('type', $package->type->value)
            ->with('features')
            ->orderBy('display_order')->orderBy('id')
            ->limit(3)
            ->get();

        return (new PackageResource($package))->detailed()->additional([
            'related' => PackageResource::collection($related)->resolve(),
        ]);
    }
}
