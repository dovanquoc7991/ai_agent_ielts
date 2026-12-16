<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\AnswerGameRequest;
use App\Http\Requests\Api\V1\Vocabulary\StartGameRequest;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\GameSessionResource;
use App\Services\Games\GameService;
use App\Services\Gamification\XpService;
use App\Services\Spelling\SpellingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Vocabulary games and gamification of the signed-in learner. Another user's session is 404. */
class GameController extends Controller
{
    public function __construct(private readonly GameService $games, private readonly XpService $xp, private readonly SpellingService $spelling) {}

    public function index(VocabularyListRequest $request): mixed
    {
        return GameSessionResource::collection($this->games->history($request->user(), $request->perPage(15)));
    }

    public function store(StartGameRequest $request): JsonResponse
    {
        $session = $this->games->create($request->user(), $request->validated(), $created);

        return response()->json(['data' => $session], $created ? 201 : 200);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return response()->json(['data' => $this->games->show($request->user(), $id)]);
    }

    public function answer(AnswerGameRequest $request, string $id): JsonResponse
    {
        return response()->json(['data' => $this->games->answer($request->user(), $id, (int) $request->validated('position'),
            $request->validated('response'), $request->validated('response_ms'), (bool) $request->validated('skipped'))]);
    }

    public function finish(Request $request, string $id): JsonResponse
    {
        return response()->json(['data' => $this->games->finish($request->user(), $id)]);
    }

    /** Per-game numbers for the practice list. */
    public function stats(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->games->stats($request->user())]);
    }

    public function gamification(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['data' => $this->xp->summary($user) + ['games' => $this->games->quota($user), 'lab' => $this->spelling->quota($user)]]);
    }
}
