<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\PackageRequest;
use App\Http\Resources\Api\V1\Admin\AdminPackageResource;
use App\Models\Package;
use App\Services\Admin\PackageAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PackageController extends Controller
{
    public function __construct(private readonly PackageAdminService $packages) {}

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = Package::query()->with('features')->withCount('orderItems');

        match ($v['archived'] ?? 'none') {
            'with' => $query->withTrashed(),
            'only' => $query->onlyTrashed(),
            default => null,
        };
        foreach (['status', 'type'] as $f) {
            if (isset($v[$f])) {
                $query->where($f, $v[$f]);
            }
        }
        if (array_key_exists('featured', $v)) {
            $query->where('is_featured', $request->boolean('featured'));
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('name', 'like', $term)->orWhere('slug', 'like', $term)->orWhere('short_description', 'like', $term));
        }
        match ($v['sort'] ?? 'display_order') {
            'newest' => $query->orderByDesc('created_at')->orderByDesc('id'),
            'price_asc' => $query->orderBy('price_amount'),
            'price_desc' => $query->orderByDesc('price_amount'),
            'name' => $query->orderBy('name'),
            default => $query->orderBy('display_order'),
        };
        $query->orderBy('id');

        return AdminPackageResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(Request $request, int $id): AdminPackageResource
    {
        return new AdminPackageResource($this->find($id)->load('features')->loadCount('orderItems'));
    }

    public function store(PackageRequest $request): JsonResponse
    {
        $package = $this->packages->create($request->validated(), $request->user(), $request);

        return (new AdminPackageResource($package->loadCount('orderItems')))->response()->setStatusCode(201);
    }

    public function update(PackageRequest $request, int $id): AdminPackageResource
    {
        $package = $this->packages->update($this->find($id), $request->validated(), $request->user(), $request);

        return new AdminPackageResource($package->loadCount('orderItems'));
    }

    public function archive(Request $request, int $id): AdminPackageResource
    {
        $package = $this->packages->archive($this->find($id), $request->user(), $request);

        return new AdminPackageResource($package->load('features')->loadCount('orderItems'));
    }

    public function restore(Request $request, int $id): AdminPackageResource
    {
        $package = $this->packages->restore($this->find($id), $request->user(), $request);

        return new AdminPackageResource($package->load('features')->loadCount('orderItems'));
    }

    private function find(int $id): Package
    {
        return Package::withTrashed()->findOrFail($id);
    }
}
