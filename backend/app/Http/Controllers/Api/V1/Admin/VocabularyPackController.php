<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\PackStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyDistributeRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyGroupRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyOrderRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyPackRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyPackWordsBulkRequest;
use App\Services\Vocabulary\PackService;
use Illuminate\Http\JsonResponse;

/** Admin: vocabulary types (groups), their packs, publishing and archiving, and the even distribution of a pack's words. */
class VocabularyPackController extends Controller
{
    public function __construct(private readonly PackService $packs) {}

    public function groups(AdminActionRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->packs->groups()]);
    }

    public function storeGroup(VocabularyGroupRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->packs->createGroup($request->validated(), $request->user(), $request)], 201);
    }

    public function updateGroup(VocabularyGroupRequest $request, string $slug): JsonResponse
    {
        return response()->json(['data' => $this->packs->updateGroup($this->packs->findGroup($slug), $request->validated(), $request->user(), $request)]);
    }

    /** Packs of a type; `?status=DRAFT|PUBLISHED|ARCHIVED` filters, no filter lists every pack. */
    public function index(AdminActionRequest $request, string $slug): JsonResponse
    {
        $status = PackStatus::tryFrom((string) $request->query('status'));

        return response()->json(['data' => $this->packs->packs($this->packs->findGroup($slug), $status)]);
    }

    public function store(VocabularyPackRequest $request, string $slug): JsonResponse
    {
        return response()->json(['data' => $this->packs->createPack($this->packs->findGroup($slug), $request->validated(), $request->user(), $request)], 201);
    }

    public function order(VocabularyOrderRequest $request, string $slug): JsonResponse
    {
        return response()->json(['data' => $this->packs->reorderPacks($this->packs->findGroup($slug), $request->ids(), $request->user(), $request)]);
    }

    public function show(AdminActionRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->pack($this->packs->findPack($publicId))]);
    }

    public function update(VocabularyPackRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->updatePack($this->packs->findPack($publicId), $request->validated(), $request->user(), $request)]);
    }

    /** Archives the pack (never a hard delete). */
    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->packs->archivePack($this->packs->findPack($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function distribute(VocabularyDistributeRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->distribute($this->packs->findPack($publicId), $request->options(), $request->user(), $request)]);
    }

    public function storeWords(VocabularyPackWordsBulkRequest $request, string $publicId): JsonResponse
    {
        return response()->json(['data' => $this->packs->addWordsToPack($this->packs->findPack($publicId), $request->ids(), $request->words(), $request->user(), $request)], 201);
    }
}
