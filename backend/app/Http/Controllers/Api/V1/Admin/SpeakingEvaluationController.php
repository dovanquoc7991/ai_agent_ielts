<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\SpeakingScoreRequest;
use App\Models\SpeakingRecording;
use App\Services\Speaking\RecordingService;
use App\Services\Speaking\SpeakingExaminerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** ADMIN-only Speaking evaluation: queue, open a submission, listen (audited), score, purge audio. */
class SpeakingEvaluationController extends Controller
{
    public function __construct(
        private readonly SpeakingExaminerService $examiner,
        private readonly RecordingService $recordings,
    ) {}

    public function queue(ListRequest $request): JsonResponse
    {
        $filter = $request->validate(['filter' => ['sometimes', Rule::in(SpeakingExaminerService::FILTERS)]])['filter'] ?? 'pending';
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

    public function score(SpeakingScoreRequest $request, string $publicId): JsonResponse
    {
        $record = $this->examiner->score($this->examiner->find($publicId), $request->user(), $request->criteria(), $request->validated('comment'), $request);

        return response()->json(['data' => [
            'id' => $record->public_id, 'status' => $record->status->value, 'band' => (float) $record->band, 'criteria' => $record->criteria,
        ]], 201);
    }

    /** Signed stream URL for one take; every grant is audited as `recording.accessed`. */
    public function playback(Request $request, string $id): JsonResponse
    {
        $recording = SpeakingRecording::query()->where('public_id', $id)->firstOrFail();

        return response()->json(['data' => $this->examiner->playback($recording, $request->user(), $request)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function purge(Request $request, string $id): JsonResponse
    {
        $recording = SpeakingRecording::query()->where('public_id', $id)->firstOrFail();
        $r = $this->recordings->purgeByAdmin($recording, $request->user(), $request);

        return response()->json(['data' => ['id' => $r->public_id, 'status' => $r->status->value, 'deleted_at' => $r->deleted_at?->toIso8601String()]]);
    }
}
