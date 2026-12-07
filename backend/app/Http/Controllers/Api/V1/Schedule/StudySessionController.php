<?php

namespace App\Http\Controllers\Api\V1\Schedule;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Schedule\ScheduleRangeRequest;
use App\Http\Requests\Api\V1\Schedule\StudySessionRequest;
use App\Services\Schedule\StudySessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Personal study sessions of the signed-in learner (ADR-019, DRAFT). Another user's id is 404. */
class StudySessionController extends Controller
{
    public function __construct(private readonly StudySessionService $sessions) {}

    public function index(ScheduleRangeRequest $request): JsonResponse
    {
        $items = $this->sessions->between($request->user(), $request->from(), $request->to());

        return response()->json(['data' => $items->map(StudySessionService::present(...))->values()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function store(StudySessionRequest $request): JsonResponse
    {
        $session = $this->sessions->create($request->user(), $request->payload());

        return response()->json(['data' => StudySessionService::present($session)], 201);
    }

    public function update(StudySessionRequest $request, string $id): JsonResponse
    {
        $session = $this->sessions->find($request->user(), $id);

        return response()->json(['data' => StudySessionService::present($this->sessions->update($session, $request->payload()))]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $this->sessions->find($request->user(), $id)->delete();

        return response()->json(null, 204);
    }
}
