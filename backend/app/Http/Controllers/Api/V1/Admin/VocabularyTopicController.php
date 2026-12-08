<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyTopicRequest;
use App\Http\Resources\Api\V1\Admin\AdminVocabTopicResource;
use App\Models\VocabTopic;
use App\Services\Vocabulary\WordAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Admin CRUD of vocabulary topics (a few dozen rows, not paginated). */
class VocabularyTopicController extends Controller
{
    public function __construct(private readonly WordAdminService $words) {}

    public function index(AdminActionRequest $request): AnonymousResourceCollection
    {
        return AdminVocabTopicResource::collection(VocabTopic::query()->withCount('words')->orderBy('position')->orderBy('name_en')->get());
    }

    public function store(VocabularyTopicRequest $request): JsonResponse
    {
        $topic = $this->words->createTopic($request->validated() + ['position' => 0], $request->user(), $request);

        return (new AdminVocabTopicResource($topic))->response()->setStatusCode(201);
    }

    public function update(VocabularyTopicRequest $request, string $id): AdminVocabTopicResource
    {
        $topic = VocabTopic::query()->withCount('words')->findOrFail($id);

        return new AdminVocabTopicResource($this->words->updateTopic($topic, $request->validated(), $request->user(), $request));
    }

    public function destroy(AdminActionRequest $request, string $id): JsonResponse
    {
        $this->words->deleteTopic(VocabTopic::query()->findOrFail($id), $request->user(), $request);

        return response()->json(null, 204);
    }
}
