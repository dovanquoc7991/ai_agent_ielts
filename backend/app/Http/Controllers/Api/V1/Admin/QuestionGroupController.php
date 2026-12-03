<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\QuestionGroupRequest;
use App\Http\Resources\Api\V1\Admin\AdminQuestionGroupResource;
use App\Models\QuestionGroup;
use App\Services\QuestionBank\QuestionBankService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QuestionGroupController extends Controller
{
    public function __construct(private readonly QuestionBankService $bank) {}

    private function find(string $id): QuestionGroup
    {
        return QuestionGroup::query()->where('public_id', $id)->firstOrFail();
    }

    public function index(ListRequest $request)
    {
        $v = $request->validated();
        $query = QuestionGroup::query()->with('passage')->withCount('questions');
        foreach (['skill', 'question_type', 'module', 'status'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if (isset($v['passage_id'])) {
            $query->whereHas('passage', fn ($q) => $q->where('public_id', $v['passage_id']));
        }
        if ($request->boolean('latest_only')) {
            $query->whereRaw('question_groups.revision = (select max(r.revision) from question_groups r where r.lineage_id = question_groups.lineage_id)');
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('instruction', 'like', $term)->orWhere('public_id', 'like', $term));
        }

        return AdminQuestionGroupResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(Request $request, string $publicId): JsonResponse
    {
        $group = $this->bank->loadGroup($this->find($publicId));

        return response()->json(['data' => new AdminQuestionGroupResource($group), 'meta' => ['usage' => $this->bank->usage($group)]]);
    }

    public function store(QuestionGroupRequest $request): JsonResponse
    {
        $group = $this->bank->createGroup($request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminQuestionGroupResource($group)], 201);
    }

    /** A frozen group is never mutated: the response is the NEW revision (201, `meta.revised_from`). */
    public function update(QuestionGroupRequest $request, string $publicId): JsonResponse
    {
        $old = $this->find($publicId);
        [$group, $revised] = $this->bank->updateGroup($old, $request->validated(), $request->user(), $request);

        return response()->json(
            ['data' => new AdminQuestionGroupResource($group), 'meta' => ['revised' => $revised, 'revised_from' => $revised ? $old->public_id : null]],
            $revised ? 201 : 200,
        );
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->bank->deleteGroup($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function archive(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminQuestionGroupResource($this->bank->archive($this->find($publicId), $request->user(), $request))]);
    }

    public function restore(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminQuestionGroupResource($this->bank->restore($this->find($publicId), $request->user(), $request))]);
    }
}
