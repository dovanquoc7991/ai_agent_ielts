<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\BundleStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\BundleItemsRequest;
use App\Http\Requests\Api\V1\Admin\BundleRequest;
use App\Http\Requests\Api\V1\Admin\ExamSetThumbnailRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminBundleResource;
use App\Models\ExamBundle;
use App\Models\ExamSet;
use App\Services\Bundles\BundleAdminService;
use Illuminate\Http\JsonResponse;

/** Admin authoring of exam bundles (ADR-023). Thin: validation in the requests, rules in BundleAdminService. */
class ExamBundleController extends Controller
{
    public function __construct(private readonly BundleAdminService $bundles) {}

    private function find(string $id): ExamBundle
    {
        return ExamBundle::query()->where('public_id', $id)->firstOrFail();
    }

    private function detail(ExamBundle $bundle, int $status = 200): JsonResponse
    {
        $bundle = $bundle->fresh();
        $this->bundles->annotate([$bundle]);

        return response()->json(['data' => (new AdminBundleResource($bundle))->withItems()], $status);
    }

    public function index(ListRequest $request)
    {
        $v = $request->validated();
        $query = ExamBundle::query();
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title_en', 'like', $term)->orWhere('title_vi', 'like', $term)->orWhere('slug', 'like', $term));
        }
        $page = $query->orderBy('position')->orderByDesc('id')->paginate($request->perPage())->withQueryString();
        $this->bundles->annotate($page->items());

        return AdminBundleResource::collection($page);
    }

    public function show(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->find($publicId));
    }

    public function store(BundleRequest $request): JsonResponse
    {
        return $this->detail($this->bundles->create($request->validated(), $request->user(), $request), 201);
    }

    public function update(BundleRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->bundles->update($this->find($publicId), $request->validated(), $request->user(), $request));
    }

    public function publish(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->bundles->setStatus($this->find($publicId), BundleStatus::PUBLISHED, $request->user(), $request));
    }

    public function archive(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->bundles->setStatus($this->find($publicId), BundleStatus::ARCHIVED, $request->user(), $request));
    }

    public function uploadThumbnail(ExamSetThumbnailRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->bundles->setThumbnail($this->find($publicId), $request->file('thumbnail'), $request->user(), $request));
    }

    public function removeThumbnail(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return $this->detail($this->bundles->removeThumbnail($this->find($publicId), $request->user(), $request));
    }

    public function addItems(BundleItemsRequest $request, string $publicId): JsonResponse
    {
        $bundle = $this->find($publicId);
        $this->bundles->addItems($bundle, $request->validated('exam_set_ids'), $request->user(), $request);

        return $this->detail($bundle);
    }

    public function removeItem(AdminActionRequest $request, string $publicId, string $setId): JsonResponse
    {
        $bundle = $this->find($publicId);
        $this->bundles->removeItem($bundle, ExamSet::query()->where('public_id', $setId)->firstOrFail(), $request->user(), $request);

        return $this->detail($bundle);
    }

    public function reorderItems(BundleItemsRequest $request, string $publicId): JsonResponse
    {
        $bundle = $this->find($publicId);
        $this->bundles->reorder($bundle, $request->validated('exam_set_ids'), $request->user(), $request);

        return $this->detail($bundle);
    }
}
