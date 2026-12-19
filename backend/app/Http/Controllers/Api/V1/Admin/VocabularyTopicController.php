<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyTopicRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyTopicUpdateRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyTopicWordsRequest;
use App\Models\VocabTopic;
use App\Services\Vocabulary\PackService;
use App\Services\Vocabulary\TopicWordService;
use Illuminate\Http\JsonResponse;

/** The vocabulary topics: admins read them, add new ones, rename them, delete unused ones and change the words of an IELTS topic. */
class VocabularyTopicController extends Controller
{
    public function __construct(private readonly TopicWordService $topics, private readonly PackService $packs) {}

    /** The IELTS topics (the JSON editor); `?scope=all` lists every reusable topic, with `?pack=<id>` marking those already in that pack. */
    public function index(AdminActionRequest $request): JsonResponse
    {
        if ($request->query('scope') === 'all') {
            $pack = $request->query('pack');

            return response()->json(['data' => $this->packs->reusableTopics(is_string($pack) && $pack !== '' ? $this->packs->findPack($pack) : null)]);
        }

        return response()->json(['data' => $this->topics->topics()]);
    }

    /** Renames a topic in every pack that uses it. */
    public function update(VocabularyTopicUpdateRequest $request, string $slug): JsonResponse
    {
        $v = $request->validated();
        $topic = $this->find($slug);
        $this->packs->updateTopic($topic, $v['name'] ?? $topic->name_en, $v['name_vi'] ?? $topic->name_vi, $request->user(), $request);

        return response()->json(['data' => ['id' => $topic->slug, 'name' => $topic->name_en, 'name_vi' => $topic->name_vi]]);
    }

    /** 409 `topic_in_use` while any station uses the topic. */
    public function destroy(AdminActionRequest $request, string $slug): JsonResponse
    {
        $this->packs->deleteTopic($this->find($slug), $request->user(), $request);

        return response()->json(null, 204);
    }

    public function store(VocabularyTopicRequest $request): JsonResponse
    {
        $v = $request->validated();
        $topic = $this->topics->createTopic($v['slug'], $v['name'], $v['name_vi'], $request->user(), $request);

        return response()->json(['data' => $this->topics->topicSummary($topic)], 201);
    }

    public function show(AdminActionRequest $request, string $slug): JsonResponse
    {
        return response()->json(['data' => $this->topics->topic($this->find($slug))]);
    }

    /** Saves the words of a topic from JSON, or only reports the changes with `dry_run`. */
    public function replace(VocabularyTopicWordsRequest $request, string $slug): JsonResponse
    {
        $topic = $this->find($slug);
        $report = $this->topics->replace($topic, $request->validated('revision'), $request->levels(), $request->boolean('dry_run'), $request->user(), $request);

        return response()->json(['data' => $report]);
    }

    private function find(string $slug): VocabTopic
    {
        return VocabTopic::query()->where('slug', $slug)->firstOrFail();
    }
}
