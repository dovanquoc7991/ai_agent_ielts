<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Exams\CreateRecordingRequest;
use App\Http\Requests\Api\V1\Exams\FinalizeRecordingRequest;
use App\Services\Exams\AttemptStateService;
use App\Services\Speaking\RecordingService;
use App\Services\Speaking\SpeakingConfig;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

/** Student Speaking recordings. Owner-only (404 for anyone else's attempt or take); responses are never cacheable. */
class RecordingController extends Controller
{
    public function __construct(
        private readonly RecordingService $recordings,
        private readonly AttemptStateService $state,
    ) {}

    public function index(Request $request, string $id): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);

        return $this->json([
            'data' => $this->recordings->listFor($attempt)->map(fn ($r) => $this->recordings->present($r, $attempt))->values()->all(),
            'meta' => SpeakingConfig::mode($attempt->mode) + ['segment_max_bytes' => $this->recordings->segmentMaxBytes()],
        ]);
    }

    public function store(CreateRecordingRequest $request, string $id): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);
        $v = $request->validated();
        $result = $this->recordings->createTake($attempt, $v['question_id'], strtolower($v['client_recording_id']), $v['mime_type']);
        $recording = $result['recording']->load('question.group');

        $response = $this->json([
            'data' => $this->recordings->present($recording, $attempt) + ['upload' => $this->recordings->uploadLimits($recording->question)],
        ], $result['replayed'] ? 200 : 201);

        return $result['replayed'] ? $response->header('Idempotent-Replayed', 'true') : $response;
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $recording = $this->recordings->findOwned($request->user(), $id);

        return $this->json(['data' => $this->recordings->present($recording, $recording->attempt)]);
    }

    /** Raw body PUT: the bytes of one slice of the recorder stream, `Content-Type` = the recorded type. */
    public function segment(Request $request, string $id, int $seq): JsonResponse
    {
        $recording = $this->recordings->findOwned($request->user(), $id);
        $max = $this->recordings->segmentMaxBytes();
        $declared = $request->headers->get('Content-Length');
        if ($declared !== null && (int) $declared > $max) {
            throw new ApiProblemException(413, 'The segment is larger than the allowed size.', 'segment_too_large');
        }
        $stream = $request->getContent(true);
        $body = is_resource($stream) ? (string) stream_get_contents($stream, $max + 1) : '';

        $result = $this->recordings->putSegment(
            $recording, $seq, (string) $request->headers->get('Content-Type'), $body, $request->headers->get('X-Segment-Sha256'),
        );
        $r = $result['recording'];
        $response = $this->json(['data' => $this->recordings->present($r, $recording->attempt)]);

        return $result['replayed'] ? $response->header('Idempotent-Replayed', 'true') : $response;
    }

    public function finalize(FinalizeRecordingRequest $request, string $id): JsonResponse
    {
        $recording = $this->recordings->findOwned($request->user(), $id);
        $result = $this->recordings->finalize($recording, $request->validated());
        $response = $this->json(['data' => $this->recordings->present($result['recording'], $recording->attempt)]);

        return $result['replayed'] ? $response->header('Idempotent-Replayed', 'true') : $response;
    }

    /** Discard a take before the lock (only where the mode allows re-recording). */
    public function destroy(Request $request, string $id): Response
    {
        $this->recordings->discard($this->recordings->findOwned($request->user(), $id));

        return response()->noContent();
    }

    /** User-requested deletion of the audio of a locked recording. Metadata and scores stay. */
    public function destroyAudio(Request $request, string $id): Response
    {
        $this->recordings->deleteByUser($this->recordings->findOwned($request->user(), $id), $request->user(), $request);

        return response()->noContent();
    }

    public function playback(Request $request, string $id): JsonResponse
    {
        $recording = $this->recordings->findOwned($request->user(), $id);
        if (! SpeakingConfig::mode($recording->attempt->mode)['playback_allowed']) {
            throw new ApiProblemException(403, 'Playback of your own recordings is not available in this mode.', 'playback_not_allowed');
        }

        return $this->json(['data' => $this->recordings->grantPlayback($recording, false)]);
    }

    /** Signed route (`signed:relative`): the signature authorizes, so the audio element and Range requests work. */
    public function stream(Request $request, string $id): SymfonyResponse
    {
        return $this->recordings->stream($id);
    }

    /** @param array<string, mixed> $body */
    private function json(array $body, int $status = 200): JsonResponse
    {
        return response()->json($body, $status)->header('Cache-Control', 'no-store, private');
    }
}
