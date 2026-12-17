<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\DeckCloneRequest;
use App\Http\Requests\Api\V1\Vocabulary\DeckRequest;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\DeckResource;
use App\Http\Resources\Api\V1\Vocabulary\UserWordResource;
use App\Http\Resources\Api\V1\Vocabulary\WordResource;
use App\Services\Entitlements\PlanService;
use App\Services\Vocabulary\DeckCoverService;
use App\Services\Vocabulary\DeckStepService;
use App\Services\Vocabulary\UserDeckService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;

/** System PUBLISHED decks (read only) and the learner's personal decks (own only, 404 otherwise). */
class DeckController extends Controller
{
    public function __construct(private readonly UserDeckService $decks) {}

    public function index(VocabularyListRequest $request): AnonymousResourceCollection
    {
        return DeckResource::collection(
            $this->decks->paginate($request->user(), $request->perPage(20), $request->validated('sort', 'position'), $request->validated('scope', 'all'), $request->validated('word'), $request->validated('q')),
        );
    }

    public function show(Request $request, string $id, DeckStepService $steps): JsonResponse
    {
        $deck = $this->decks->findVisible($request->user(), $id);
        $items = $this->decks->items($request->user(), $deck)->map(fn ($i) => [
            'position' => $i['position'],
            'word' => $i['word'] ? (new WordResource($i['word']))->toArray($request) : null,
            'user_word' => $i['user_word'] ? (new UserWordResource($i['user_word']))->toArray($request) : null,
        ]);

        // Only system decks are stages of the roadmap; a personal deck is practised as a whole.
        $extra = $deck->owner_user_id === null
            ? $steps->forDeck($request->user(), $deck, $items->count())
            : [];

        return response()->json(['data' => (new DeckResource($deck))->toArray($request) + ['words' => $items->all()] + $extra]);
    }

    public function cover(Request $request, string $id, DeckCoverService $covers)
    {
        return $covers->response($this->decks->findVisible($request->user(), $id));
    }

    public function store(DeckRequest $request): JsonResponse
    {
        return (new DeckResource($this->decks->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function clone(DeckCloneRequest $request, string $id): JsonResponse
    {
        $source = $this->decks->findVisible($request->user(), $id);

        return (new DeckResource($this->decks->cloneDeck($request->user(), $source, $request->validated('title'))))->response()->setStatusCode(201);
    }

    public function update(DeckRequest $request, string $id): DeckResource
    {
        $deck = $this->decks->findOwned($request->user(), $id);

        return new DeckResource($this->decks->update($deck, $request->validated()));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $this->decks->delete($this->decks->findOwned($request->user(), $id));

        return response()->json(null, 204);
    }

    public function addWord(Request $request, string $id, string $ref): JsonResponse
    {
        $this->decks->addWord($request->user(), $this->decks->findOwned($request->user(), $id), $ref);

        return response()->json(null, 204);
    }

    public function removeWord(Request $request, string $id, string $ref): JsonResponse
    {
        $this->decks->removeWord($request->user(), $this->decks->findOwned($request->user(), $id), $ref);

        return response()->json(null, 204);
    }

    /**
     * Deck practice is checked in the browser, so the only server-side effect of a wrong answer is the shared daily heart.
     *
     * @throws ApiProblemException 403 hearts_exhausted
     */
    public function practiceMiss(Request $request, string $id, PlanService $plans): JsonResponse
    {
        $user = $request->user();
        $this->decks->findVisible($user, $id);
        $hearts = DB::transaction(fn () => $plans->chargeHeart($user));

        return response()->json(['data' => ['hearts' => $hearts]]);
    }

    /**
     * A wrong answer while practising the learner's own words (no deck): spends one shared daily heart.
     *
     * @throws ApiProblemException 403 hearts_exhausted
     */
    public function wordsMiss(Request $request, PlanService $plans): JsonResponse
    {
        $hearts = DB::transaction(fn () => $plans->chargeHeart($request->user()));

        return response()->json(['data' => ['hearts' => $hearts]]);
    }
}
