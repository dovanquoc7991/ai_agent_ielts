<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Exams\ClientRequest;
use App\Services\Exams\AttemptStateService;
use App\Services\Exams\AudioGrantService;
use App\Services\QuestionBank\MediaAssetService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Controlled media for attempts: an owner-scoped grant, then a signed stream (no storage path ever leaves the server). */
class AttemptMediaController extends Controller
{
    public function __construct(
        private readonly AudioGrantService $grants,
        private readonly AttemptStateService $state,
        private readonly MediaAssetService $media,
    ) {}

    public function grant(ClientRequest $request, string $id, string $mediaId): JsonResponse
    {
        $attempt = $this->state->find($request->user(), $id);

        return response()->json(['data' => $this->grants->grant($attempt, $mediaId, $request->validated('client_id'))])
            ->header('Cache-Control', 'no-store, private');
    }

    /** Route middleware `signed:relative`: the signature, not a session, authorizes this request (audio element, Range). */
    public function stream(Request $request, string $id, string $mediaId): Response
    {
        return $this->media->stream($this->grants->streamable($id, $mediaId));
    }
}
