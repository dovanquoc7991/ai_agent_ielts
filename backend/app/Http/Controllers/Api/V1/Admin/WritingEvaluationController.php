<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\WritingScoreRequest;
use App\Services\Writing\WritingExaminerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** ADMIN-only Writing evaluation: queue, open a submission (essay text), score and verify. */
class WritingEvaluationController extends Controller
{
    public function __construct(private readonly WritingExaminerService $examiner) {}

    public function queue(ListRequest $request): JsonResponse
    {
        $filter = $request->validate(['filter' => ['sometimes', Rule::in(WritingExaminerService::FILTERS)]])['filter'] ?? 'pending';
        $page = $this->examiner->queue($filter, $request->perPage());

        return response()->json([
            'data' => $page->getCollection()->map(fn ($r) => $this->examiner->presentQueueItem($r))->values()->all(),
            'meta' => ['filter' => $filter, 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ])->header('Cache-Control', 'no-store, private');
    }

    public function show(Request $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->examiner->open($this->examiner->find($publicId), $request->user(), $request)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function score(WritingScoreRequest $request, string $publicId): JsonResponse
    {
        $record = $this->examiner->score($this->examiner->find($publicId), $request->user(), $request->criteria(), $request->validated('comment'), $request);

        return response()->json(['data' => [
            'id' => $record->public_id, 'status' => $record->status->value, 'band' => (float) $record->band, 'criteria' => $record->criteria,
        ]], 201);
    }
}
