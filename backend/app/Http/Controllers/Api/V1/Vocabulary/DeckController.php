<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\DeckRequest;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\DeckResource;
use App\Http\Resources\Api\V1\Vocabulary\UserWordResource;
use App\Http\Resources\Api\V1\Vocabulary\WordResource;
use App\Services\Vocabulary\UserDeckService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** System PUBLISHED decks (read only) and the learner's personal decks (own only, 404 otherwise). */
class DeckController extends Controller
{
    public function __construct(private readonly UserDeckService $decks) {}

    public function index(VocabularyListRequest $request): AnonymousResourceCollection
    {
        return DeckResource::collection(
            $this->decks->paginate($request->user(), $request->perPage(20), $request->validated('sort', 'position')),
        );
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $deck = $this->decks->findVisible($request->user(), $id);
        $items = $this->decks->items($request->user(), $deck)->map(fn ($i) => [
            'position' => $i['position'],
            'word' => $i['word'] ? (new WordResource($i['word']))->toArray($request) : null,
            'user_word' => $i['user_word'] ? (new UserWordResource($i['user_word']))->toArray($request) : null,
        ]);

        return response()->json(['data' => (new DeckResource($deck))->toArray($request) + ['words' => $items->all()]]);
    }

    public function store(DeckRequest $request): JsonResponse
    {
        return (new DeckResource($this->decks->create($request->user(), $request->validated())))->response()->setStatusCode(201);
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
}
