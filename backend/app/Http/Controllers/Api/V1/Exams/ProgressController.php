<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Exams\ProgressSummaryRequest;
use App\Services\Exams\ProgressService;
use App\Services\Exams\StudyTimeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Learner progress summary (ADR-018): the signed-in user's own attempts only, no feature gate. */
class ProgressController extends Controller
{
    public function __construct(private readonly ProgressService $progress) {}

    public function summary(ProgressSummaryRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->progress->summary($request->user(), $request->range())])
            ->header('Cache-Control', 'no-store, private');
    }

    public function heartbeat(Request $request, StudyTimeService $studyTime): Response
    {
        $validated = $request->validate(['active' => ['required', 'boolean']]);
        $studyTime->heartbeat($request->user(), (bool) $validated['active']);

        return response()->noContent();
    }
}
