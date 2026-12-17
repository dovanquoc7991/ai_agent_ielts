<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyTopicWordsRequest;
use App\Models\VocabTopic;
use App\Services\Vocabulary\TopicWordService;
use Illuminate\Http\JsonResponse;

/** The IELTS vocabulary topics. They are part of the system: admins read them and change their words, never the topics. */
class VocabularyTopicController extends Controller
{
    public function __construct(private readonly TopicWordService $topics) {}

    public function index(AdminActionRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->topics->topics()]);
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
