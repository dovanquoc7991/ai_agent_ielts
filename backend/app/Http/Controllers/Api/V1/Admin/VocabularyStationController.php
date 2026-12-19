<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyConfirmRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyMoveWordRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyOrderRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyStationRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyStationWordRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyStationWordsBulkRequest;
use App\Services\Vocabulary\PackService;
use Illuminate\Http\JsonResponse;

/** Admin: the stations (topics) of a pack and the words of each station. */
class VocabularyStationController extends Controller
{
    public function __construct(private readonly PackService $packs) {}

    public function store(VocabularyStationRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->addStation($this->packs->findPack($publicId), $request->topic(), $request->user(), $request)], 201);
    }

    public function update(VocabularyStationRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->updateStation($this->packs->findStation($publicId), $request->validated(), $request->user(), $request)]);
    }

    public function order(VocabularyOrderRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->reorderStations($this->packs->findPack($publicId), $request->ids(), $request->user(), $request)]);
    }

    /** Removes the topic from the pack; `confirm` is needed when learners have started the station. */
    public function destroy(VocabularyConfirmRequest $request, string $publicId): JsonResponse
    {
        $this->packs->removeStation($this->packs->findStation($publicId), $request->boolean('confirm'), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function addWord(VocabularyStationWordRequest $request, string $publicId): JsonResponse
    {
        $new = $request->newWord();
        $report = $this->packs->addWords($this->packs->findStation($publicId), $request->ids(), $new ? [$new] : [], true, $request->user(), $request);

        return response()->json(['data' => $report], 201);
    }

    public function addWords(VocabularyStationWordsBulkRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->addWords($this->packs->findStation($publicId), $request->ids(), $request->words(), false, $request->user(), $request)], 201);
    }

    public function orderWords(VocabularyOrderRequest $request, string $publicId): JsonResponse
    {
        $this->packs->reorderWords($this->packs->findStation($publicId), $request->ids(), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function removeWord(AdminActionRequest $request, string $publicId, string $wordId): JsonResponse
    {
        $this->packs->removeWord($this->packs->findStation($publicId), $this->packs->findWord($wordId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function moveWord(VocabularyMoveWordRequest $request, string $publicId, string $wordId): JsonResponse
    {
        $this->packs->moveWord($this->packs->findStation($publicId), $this->packs->findWord($wordId), $this->packs->findStation($request->validated('to_station')), $request->user(), $request);

        return response()->json(null, 204);
    }
}
