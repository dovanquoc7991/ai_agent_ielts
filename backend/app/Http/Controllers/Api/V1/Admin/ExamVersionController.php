<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\ExamMode;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ExamPreviewRequest;
use App\Http\Requests\Api\V1\Admin\ExamVersionRequest;
use App\Http\Resources\Api\V1\Admin\AdminExamVersionResource;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamPreviewService;
use App\Services\Exams\ExamPublishService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamVersionController extends Controller
{
    public function __construct(
        private readonly ExamAdminService $exams,
        private readonly ExamPublishService $publisher,
        private readonly ExamPreviewService $preview,
    ) {}

    private function set(string $publicId): ExamSet
    {
        return ExamSet::query()->where('public_id', $publicId)->firstOrFail();
    }

    private function version(ExamSet $set, int $version): ExamVersion
    {
        return $this->exams->findVersion($set, $version);
    }

    private function present(ExamVersion $version): JsonResponse
    {
        return response()->json(['data' => new AdminExamVersionResource($this->exams->loadComposition($version))]);
    }

    public function store(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $version = $this->exams->createDraftVersion($this->set($publicId), $request->user(), $request);

        return $this->present($version)->setStatusCode(201);
    }

    public function show(Request $request, string $publicId, int $version): JsonResponse
    {
        return $this->present($this->version($this->set($publicId), $version));
    }

    public function update(ExamVersionRequest $request, string $publicId, int $version): JsonResponse
    {
        $set = $this->set($publicId);
        $updated = $this->exams->updateVersion($set, $this->version($set, $version), $request->validated(), $request->user(), $request);

        return $this->present($updated);
    }

    public function destroy(AdminActionRequest $request, string $publicId, int $version): JsonResponse
    {
        $set = $this->set($publicId);
        $this->exams->deleteVersion($set, $this->version($set, $version), $request->user(), $request);

        return response()->json(null, 204);
    }

    /** Dry run of the publish validation: 200 with the issues keyed by element path; nothing changes. */
    public function validateVersion(Request $request, string $publicId, int $version): JsonResponse
    {
        $issues = $this->publisher->issues($this->version($this->set($publicId), $version));

        return response()->json(['data' => ['valid' => $issues === [], 'issues' => (object) $issues]]);
    }

    public function publish(AdminActionRequest $request, string $publicId, int $version): JsonResponse
    {
        $set = $this->set($publicId);
        $published = $this->publisher->publish($set, $this->version($set, $version), $request->user(), $request);

        return $this->present($published);
    }

    public function archive(AdminActionRequest $request, string $publicId, int $version): JsonResponse
    {
        $set = $this->set($publicId);
        $archived = $this->exams->archiveVersion($set, $this->version($set, $version), $request->user(), $request);

        return $this->present($archived);
    }

    /** Read-only: no attempt, no entitlement lookup or usage. Only a preview with answer keys writes an audit row. */
    public function preview(ExamPreviewRequest $request, string $publicId, int $version): JsonResponse
    {
        $mode = $request->filled('mode') ? ExamMode::from($request->input('mode')) : null;
        $data = $this->preview->compose($this->version($this->set($publicId), $version), $mode, $request->boolean('include_keys'), $request);

        return response()->json(['data' => $data])->header('Cache-Control', 'no-store, private');
    }
}
