<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Services\Exams\ExamAdminService;
use Illuminate\Http\JsonResponse;

/** GET /admin/exam-parts: the parts an admin can pick when composing a full Reading/Listening test. */
class ExamPartController extends Controller
{
    public function __construct(private readonly ExamAdminService $exams) {}

    public function index(ListRequest $request): JsonResponse
    {
        $filters = $request->validated() + ['like' => $request->like('q')];
        $page = $this->exams->availableParts($filters, $request->perPage());

        $data = $page->getCollection()->map(function ($p) {
            $number = ExamAdminService::partNumber($p->label);
            $published = $p->set_status === 'PUBLISHED' && $p->version_status === 'PUBLISHED' && (int) $p->set_current_version_id === (int) $p->version_id;

            return [
                'exam_set_id' => $p->set_public_id,
                'title' => $p->set_title,
                'skill' => $p->set_skill,
                'module' => $p->set_module,
                'status' => $p->set_status,
                'version' => (int) $p->version_no,
                'part_number' => $number,
                'label' => $p->label,
                'passage' => $p->passage ? [
                    'id' => $p->passage->public_id, 'title' => $p->passage->title,
                    'has_audio' => $p->passage->audioAsset !== null, 'duration_ms' => $p->passage->audioAsset?->duration_ms,
                ] : null,
                'groups_count' => (int) $p->items_count,
                'composable' => $published && $number !== null,
            ];
        })->values();

        return response()->json([
            'data' => $data,
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }
}
