<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\AnswerSpellingRequest;
use App\Http\Requests\Api\V1\Vocabulary\StartSpellingMistakesRequest;
use App\Http\Requests\Api\V1\Vocabulary\StartSpellingRequest;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\SpellSessionResource;
use App\Services\Spelling\SpellingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Listening Spelling and Numbers Lab of the signed-in learner. Another user's session is 404. */
class SpellingController extends Controller
{
    public function __construct(private readonly SpellingService $spelling) {}

    public function index(VocabularyListRequest $request): mixed
    {
        return SpellSessionResource::collection($this->spelling->history($request->user(), $request->perPage(15)));
    }

    public function store(StartSpellingRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->spelling->create($request->user(), $request->validated())], 201);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return response()->json(['data' => $this->spelling->show($request->user(), $id)]);
    }

    public function answer(AnswerSpellingRequest $request, string $id): JsonResponse
    {
        $v = $request->validated();

        return response()->json(['data' => $this->spelling->answer($request->user(), $id, (int) $v['position'], (string) ($v['answer'] ?? ''),
            $v['plays'] ?? null, $v['response_ms'] ?? null, (bool) ($v['assisted'] ?? false), (bool) ($v['retry'] ?? false))]);
    }

    public function finish(Request $request, string $id): JsonResponse
    {
        return response()->json(['data' => $this->spelling->finish($request->user(), $id)]);
    }

    public function recommendations(Request $request): JsonResponse
    {
        $v = $request->validate(['attempt' => ['required', 'string', 'size:26']]);

        return response()->json(['data' => $this->spelling->recommendations($request->user(), $v['attempt'])]);
    }

    /** Per-category numbers for the practice list: level, sessions, best and recent score, last played. */
    public function stats(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->spelling->stats($request->user())]);
    }

    /** The learner's unresolved spelling mistakes (listed on the "Past mistakes" page). */
    public function mistakes(Request $request): JsonResponse
    {
        return response()->json($this->spelling->mistakes($request->user()));
    }

    /** Starts a practice session over those mistakes. */
    public function startMistakes(StartSpellingMistakesRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->spelling->createFromMistakes($request->user(), $request->validated())], 201);
    }

    public function weakSpots(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->spelling->weakSpots($request->user())]);
    }
}
