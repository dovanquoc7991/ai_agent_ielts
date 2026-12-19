<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\VocabularyAiTopicDraftRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyAiWordDraftRequest;
use App\Services\Vocabulary\VocabularyAiService;
use Illuminate\Http\JsonResponse;

/** AI drafts of vocabulary topics and words. They are not saved: the admin reviews them and saves with the normal endpoints. */
class VocabularyAiController extends Controller
{
    public function __construct(private readonly VocabularyAiService $ai) {}

    public function topics(VocabularyAiTopicDraftRequest $request): JsonResponse
    {
        $v = $request->validated();

        return response()->json(['data' => $this->ai->topicDrafts($v['theme'], (int) $v['count'], $v['language'] ?? null)]);
    }

    public function words(VocabularyAiWordDraftRequest $request): JsonResponse
    {
        $v = $request->validated();

        return response()->json(['data' => $this->ai->wordDrafts($request->topic(), $v['theme'] ?? null, (int) $v['count'], $request->level(), $v['notes'] ?? null, $request->station(), $request->pack())]);
    }
}
