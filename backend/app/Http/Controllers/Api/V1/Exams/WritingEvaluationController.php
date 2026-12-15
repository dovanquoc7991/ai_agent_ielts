<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Writing\ConsentRequest;
use App\Http\Requests\Api\V1\Writing\RequestEvaluationRequest;
use App\Services\Exams\AttemptStateService;
use App\Services\Writing\WritingEvaluationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Student Writing evaluation: AI consent, status of each Writing task, request and retry. Owner-only (404 otherwise). */
class WritingEvaluationController extends Controller
{
    private const NO_STORE = 'no-store, private';

    public function __construct(
        private readonly AttemptStateService $state,
        private readonly WritingEvaluationService $writing,
    ) {}

    public function consent(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->writing->consentState($request->user())])->header('Cache-Control', self::NO_STORE);
    }

    public function agree(ConsentRequest $request): JsonResponse
    {
        $this->writing->recordConsent($request->user());

        return response()->json(['data' => $this->writing->consentState($request->user())]);
    }

    public function index(Request $request, string $id): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);

        return response()->json(['data' => [
            'consent' => $this->consentSummary($request),
            'tasks' => $this->writing->tasks($attempt),
        ]])->header('Cache-Control', self::NO_STORE);
    }

    public function show(Request $request, string $id, string $questionId): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);

        return response()->json(['data' => $this->writing->task($attempt, $questionId)])->header('Cache-Control', self::NO_STORE);
    }

    public function store(RequestEvaluationRequest $request, string $id, string $questionId): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);
        $this->writing->request($request->user(), $attempt, $questionId, $request->language());

        return response()->json(['data' => $this->writing->task($attempt, $questionId)], 202)->header('Cache-Control', self::NO_STORE);
    }

    public function retry(Request $request, string $id, string $questionId): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);
        $this->writing->retry($request->user(), $attempt, $questionId);

        return response()->json(['data' => $this->writing->task($attempt, $questionId)], 202)->header('Cache-Control', self::NO_STORE);
    }

    /** @return array{required: bool, version: string} */
    public function consentSummary(Request $request): array
    {
        return ['required' => ! $this->writing->hasConsent($request->user()), 'version' => $this->writing->consentVersion()];
    }
}
