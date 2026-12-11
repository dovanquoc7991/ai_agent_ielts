<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\VocabDeckStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyDeckRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyStatusRequest;
use App\Http\Resources\Api\V1\Admin\AdminVocabDeckResource;
use App\Models\VocabDeck;
use App\Models\VocabWord;
use App\Services\Vocabulary\DeckAdminService;
use App\Services\Vocabulary\DeckCoverService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Admin CRUD of system decks (owner_user_id null) and their bank-word membership. DELETE is a soft delete. */
class VocabularyDeckController extends Controller
{
    public function __construct(private readonly DeckAdminService $decks) {}

    private function find(string $publicId): VocabDeck
    {
        return VocabDeck::query()->whereNull('owner_user_id')->where('public_id', $publicId)->firstOrFail();
    }

    private function resource(VocabDeck $deck, bool $detail = false): AdminVocabDeckResource
    {
        $deck->load('topic')->loadCount('deckWords');
        if ($detail) {
            $deck->load('deckWords.word');
        }

        return new AdminVocabDeckResource($deck);
    }

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = VocabDeck::query()->whereNull('owner_user_id')->with('topic')->withCount('deckWords');
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if ($term = $request->like('q')) {
            $query->where('title', 'like', $term);
        }

        return AdminVocabDeckResource::collection($query->orderBy('position')->orderBy('title')->orderBy('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminVocabDeckResource
    {
        return $this->resource($this->find($publicId), true);
    }

    public function cover(string $publicId, DeckCoverService $covers)
    {
        return $covers->response($this->find($publicId), 'no-store, private');
    }

    public function store(VocabularyDeckRequest $request): JsonResponse
    {
        return $this->resource($this->decks->create($request->validated(), $request->user(), $request))->response()->setStatusCode(201);
    }

    public function update(VocabularyDeckRequest $request, string $publicId): AdminVocabDeckResource
    {
        return $this->resource($this->decks->update($this->find($publicId), $request->validated(), $request->user(), $request), true);
    }

    public function status(VocabularyStatusRequest $request, string $publicId): AdminVocabDeckResource
    {
        $deck = $this->decks->setStatus($this->find($publicId), VocabDeckStatus::from($request->validated('status')), $request->user(), $request);

        return $this->resource($deck, true);
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->decks->delete($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function addWord(AdminActionRequest $request, string $publicId, string $wordId): JsonResponse
    {
        $this->decks->addWord($this->find($publicId), VocabWord::query()->where('public_id', $wordId)->firstOrFail(), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function removeWord(AdminActionRequest $request, string $publicId, string $wordId): JsonResponse
    {
        $this->decks->removeWord($this->find($publicId), VocabWord::query()->where('public_id', $wordId)->firstOrFail(), $request->user(), $request);

        return response()->json(null, 204);
    }
}
