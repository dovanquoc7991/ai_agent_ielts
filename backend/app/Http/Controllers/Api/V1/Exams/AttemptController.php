<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Exams\AttemptListRequest;
use App\Http\Requests\Api\V1\Exams\ClientRequest;
use App\Http\Requests\Api\V1\Exams\SaveAnswersRequest;
use App\Http\Requests\Api\V1\Exams\StartAttemptRequest;
use App\Http\Requests\Api\V1\Exams\SubmitAttemptRequest;
use App\Http\Resources\Api\V1\Exam\StudentAttemptResource;
use App\Http\Resources\Api\V1\Exam\StudentAttemptResultResource;
use App\Http\Resources\Api\V1\Exam\StudentAttemptSummaryResource;
use App\Models\ExamAttempt;
use App\Services\Exams\AnswerSaveService;
use App\Services\Exams\AttemptStartService;
use App\Services\Exams\AttemptStateService;
use App\Services\Exams\AttemptSubmitService;
use App\Services\Speaking\RecordingService;
use App\Services\Writing\WritingEvaluationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Student attempt lifecycle. Every lookup goes through AttemptStateService::find (own attempts only, 404 otherwise,
 * lazy expiry applied). Responses are never cacheable: they carry the live timer and the student's answers.
 */
class AttemptController extends Controller
{
    public function __construct(
        private readonly AttemptStartService $start,
        private readonly AttemptStateService $state,
        private readonly AnswerSaveService $answers,
        private readonly AttemptSubmitService $submit,
        private readonly WritingEvaluationService $writing,
        private readonly RecordingService $recordings,
    ) {}

    public function start(StartAttemptRequest $request, string $slug): JsonResponse
    {
        $set = $this->start->catalogQuery()->where('slug', $slug)->with('currentVersion')->firstOrFail();
        $result = $this->start->start(
            $request->user(), $set, ExamMode::from($request->validated('mode')), $request->idempotencyKey(), $request->validated('client_id'),
            (bool) $request->validated('restart', false),
        );

        $response = $this->attempt($result->attempt, $request, ['meta' => ['resumed' => $result->resumed]], $result->created() ? 201 : 200);

        return $result->replayed ? $response->header('Idempotent-Replayed', 'true') : $response;
    }

    public function index(AttemptListRequest $request)
    {
        $v = $request->validated();
        $query = ExamAttempt::query()->where('user_id', $request->user()->id)->with(['version.set', 'scoringRecords']);
        foreach (['status', 'mode'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }

        if ($request->boolean('counted')) {
            $query->whereNotNull('counted_at');
        }

        return StudentAttemptSummaryResource::collection(
            $query->orderByDesc('started_at')->orderByDesc('id')->paginate($request->perPage())->withQueryString(),
        )->response()->header('Cache-Control', 'no-store, private');
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return $this->attempt($this->state->find($request->user(), $id), $request);
    }

    public function resume(ClientRequest $request, string $id): JsonResponse
    {
        $attempt = $this->state->claim($this->state->find($request->user(), $id), $request->validated('client_id'));

        return $this->attempt($attempt, $request);
    }

    public function answers(SaveAnswersRequest $request, string $id): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);
        $this->mustBeRunning($attempt);

        $data = $this->answers->save($attempt, $request->validated('client_id'), $request->items(), $request->lastPosition());

        return response()->json(['data' => $data])->header('Cache-Control', 'no-store, private');
    }

    public function heartbeat(Request $request, string $id): Response
    {
        $this->state->heartbeat($this->state->find($request->user(), $id));

        return response()->noContent();
    }

    public function submit(SubmitAttemptRequest $request, string $id): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);
        $result = $this->submit->submit($attempt, $request->clientId(), $request->items(), $request->lastPosition());

        $response = $this->respondResult($result['attempt'], $request);

        return $result['replayed'] ? $response->header('Idempotent-Replayed', 'true') : $response;
    }

    public function result(Request $request, string $id): JsonResponse
    {
        return $this->respondResult($this->state->find($request->user(), $id), $request);
    }

    private function respondResult(ExamAttempt $attempt, Request $request): JsonResponse
    {
        if ($attempt->status === AttemptStatus::IN_PROGRESS) {
            throw ApiProblemException::conflict('attempt_not_finished', 'The result is available once the attempt has ended.');
        }
        abort_unless($attempt->status->hasResult(), 404);

        $attempt->load(['version.set', 'scoringRecords']);
        $resource = (new StudentAttemptResultResource($attempt))->withReview($this->state->review($attempt, $request))->withWriting($this->writing->tasks($attempt))->withSpeaking($this->recordings->tasks($attempt));

        return response()->json(['data' => $resource])->header('Cache-Control', 'no-store, private');
    }

    /** @param array<string, mixed> $extra */
    private function attempt(ExamAttempt $attempt, Request $request, array $extra = [], int $status = 200): JsonResponse
    {
        $attempt->load(['version.set', 'answers.question']);
        $resource = (new StudentAttemptResource($attempt))->withContent($this->state->content($attempt, $request));

        return response()->json(['data' => $resource] + $extra, $status)->header('Cache-Control', 'no-store, private');
    }

    /** A write to an ended attempt is refused before any work (lazy expiry has already run in find()). */
    private function mustBeRunning(ExamAttempt $attempt): void
    {
        if ($attempt->status !== AttemptStatus::IN_PROGRESS) {
            throw $this->state->closedProblem($attempt->status);
        }
    }
}
