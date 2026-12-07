<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Http\JsonResponse;

/** GET /admin/schedule: unified list of scheduled exams, courses and events (ADR-019, DRAFT). */
class ScheduleController extends Controller
{
    public function index(ListRequest $request, ScheduleAdminService $schedule): JsonResponse
    {
        $v = $request->validated();
        $page = $schedule->unifiedList($v['type'] ?? null, $v['status'] ?? null, $request->perPage());

        return response()->json([
            'data' => $page->getCollection()->map(ScheduleAdminService::presentRow(...))->values(),
            'links' => ['first' => $page->url(1), 'last' => $page->url($page->lastPage()), 'prev' => $page->previousPageUrl(), 'next' => $page->nextPageUrl()],
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total(), 'last_page' => $page->lastPage()],
        ]);
    }
}
