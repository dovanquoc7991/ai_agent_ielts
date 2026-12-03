<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\MediaKind;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\MediaRequest;
use App\Http\Resources\Api\V1\Admin\AdminMediaAssetResource;
use App\Models\MediaAsset;
use App\Services\QuestionBank\MediaAssetService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class MediaController extends Controller
{
    public function __construct(private readonly MediaAssetService $media) {}

    private function find(string $id): MediaAsset
    {
        return MediaAsset::query()->where('public_id', $id)->firstOrFail();
    }

    public function index(ListRequest $request)
    {
        $v = $request->validated();
        $query = MediaAsset::query();
        foreach (['kind', 'status'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('original_name', 'like', $term)->orWhere('source', 'like', $term)->orWhere('public_id', 'like', $term));
        }

        return AdminMediaAssetResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(Request $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminMediaAssetResource($this->find($publicId)->load(['uploader', 'confirmedBy']))]);
    }

    /** Authorized streaming (admin only). Local disks answer HTTP Range requests. */
    public function file(Request $request, string $publicId): Response
    {
        return $this->media->stream($this->find($publicId));
    }

    public function store(MediaRequest $request): JsonResponse
    {
        $v = $request->validated();
        $asset = $this->media->upload($request->user(), $request->file('file'), MediaKind::from($v['kind']), $v, $request);

        return response()->json(['data' => new AdminMediaAssetResource($asset->load(['uploader', 'confirmedBy']))], 201);
    }

    public function update(MediaRequest $request, string $publicId): JsonResponse
    {
        $asset = $this->media->update($this->find($publicId), $request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminMediaAssetResource($asset->load(['uploader', 'confirmedBy']))]);
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->media->delete($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }
}
