<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\PassageRequest;
use App\Http\Resources\Api\V1\Admin\AdminPassageResource;
use App\Models\Passage;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PassageController extends Controller
{
    public function __construct(private readonly QuestionBankService $bank) {}

    private function find(string $id): Passage
    {
        return Passage::query()->where('public_id', $id)->firstOrFail();
    }

    public function index(ListRequest $request)
    {
        $v = $request->validated();
        $query = Passage::query()->with('audioAsset')->withCount('groups');
        foreach (['skill', 'module', 'status'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if ($request->boolean('latest_only')) {
            $query->whereRaw('passages.revision = (select max(r.revision) from passages r where r.lineage_id = passages.lineage_id)');
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('source', 'like', $term)->orWhere('public_id', 'like', $term));
        }

        return AdminPassageResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(Request $request, string $publicId): JsonResponse
    {
        $passage = $this->find($publicId)->load('audioAsset')->loadCount('groups');

        return response()->json(['data' => new AdminPassageResource($passage)]);
    }

    public function store(PassageRequest $request): JsonResponse
    {
        $passage = $this->bank->createPassage($request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminPassageResource($passage)], 201);
    }

    /** A frozen passage is never mutated: the response is the NEW revision (201, `meta.revised_from`). */
    public function update(PassageRequest $request, string $publicId): JsonResponse
    {
        $old = $this->find($publicId);
        [$passage, $revised] = $this->bank->updatePassage($old, $request->validated(), $request->user(), $request);

        return response()->json(
            ['data' => new AdminPassageResource($passage), 'meta' => ['revised' => $revised, 'revised_from' => $revised ? $old->public_id : null]],
            $revised ? 201 : 200,
        );
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->bank->deletePassage($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function archive(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminPassageResource($this->bank->archive($this->find($publicId), $request->user(), $request))]);
    }

    public function restore(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminPassageResource($this->bank->restore($this->find($publicId), $request->user(), $request))]);
    }
}
