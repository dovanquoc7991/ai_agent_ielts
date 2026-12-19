<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ExamComposeRequest;
use App\Http\Requests\Api\V1\Admin\ExamScheduleRequest;
use App\Http\Requests\Api\V1\Admin\ExamSetRequest;
use App\Http\Requests\Api\V1\Admin\ExamSetThumbnailRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminExamSetResource;
use App\Models\ExamSet;
use App\Services\Exams\ExamAdminService;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamSetController extends Controller
{
    public function __construct(private readonly ExamAdminService $exams) {}

    private function find(string $id): ExamSet
    {
        return ExamSet::query()->where('public_id', $id)->firstOrFail();
    }

    public function index(ListRequest $request)
    {
        $v = $request->validated();
        $query = ExamSet::query()->with('currentVersion')->withCount('attempts');
        foreach (['status', 'kind', 'skill', 'module'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('slug', 'like', $term)->orWhere('public_id', 'like', $term));
        }

        return AdminExamSetResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(Request $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => new AdminExamSetResource($this->find($publicId)->load(['currentVersion', 'versions'])->loadCount('attempts'))]);
    }

    public function store(ExamSetRequest $request): JsonResponse
    {
        $set = $this->exams->createSet($request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))], 201);
    }

    /** POST /admin/exam-sets/compose: full Reading/Listening test from existing parts (DRAFT SKILL_TEST set). */
    public function compose(ExamComposeRequest $request): JsonResponse
    {
        $set = $this->exams->composeFromParts($request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))], 201);
    }

    public function update(ExamSetRequest $request, string $publicId): JsonResponse
    {
        $set = $this->exams->updateSet($this->find($publicId), $request->validated(), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))]);
    }

    /** PUT /admin/exam-sets/{id}/schedule (ADR-019, DRAFT). */
    public function schedule(ExamScheduleRequest $request, string $publicId, ScheduleAdminService $schedule): JsonResponse
    {
        $set = $schedule->updateExamSchedule($this->find($publicId), $request->start(), $request->end(), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions'])->loadCount('attempts'))]);
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->exams->deleteSet($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function archive(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $set = $this->exams->archiveSet($this->find($publicId), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))]);
    }

    public function restore(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $set = $this->exams->restoreSet($this->find($publicId), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))]);
    }

    /** POST /admin/exam-sets/{publicId}/thumbnail (multipart `thumbnail`): replaces the cover image. */
    public function uploadThumbnail(ExamSetThumbnailRequest $request, string $publicId): JsonResponse
    {
        $set = $this->exams->setThumbnail($this->find($publicId), $request->file('thumbnail'), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))]);
    }

    /** DELETE /admin/exam-sets/{publicId}/thumbnail (idempotent). */
    public function removeThumbnail(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $set = $this->exams->removeThumbnail($this->find($publicId), $request->user(), $request);

        return response()->json(['data' => new AdminExamSetResource($set->load(['currentVersion', 'versions']))]);
    }
}
