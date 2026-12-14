<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\PracticeResultsRequest;
use App\Http\Requests\Api\V1\Vocabulary\ReviewQueueRequest;
use App\Http\Requests\Api\V1\Vocabulary\SubmitReviewsRequest;
use App\Services\Vocabulary\ReviewService;
use App\Services\Vocabulary\UserWordService;
use App\Services\Vocabulary\VocabularyProgressService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Daily review: queue, batch submission and progress of the signed-in learner. */
class ReviewController extends Controller
{
    public function __construct(
        private readonly ReviewService $reviews,
        private readonly VocabularyProgressService $progress,
        private readonly UserWordService $words,
    ) {}

    public function queue(ReviewQueueRequest $request): JsonResponse
    {
        $user = $request->user();
        $limit = (int) $request->input('limit', config('vocabulary.daily.review_batch', 30));
        $q = $this->reviews->queue($user, $limit, (int) $request->input('offset', 0));
        $s = $this->words->settings($user);

        return response()->json([
            'data' => $q['cards'],
            'meta' => ['counts' => $q['counts'], 'has_more' => $q['has_more'], 'next_offset' => $q['next_offset'],
                'accent' => $s->accent, 'show_vi' => (bool) $s->show_vi],
        ]);
    }

    public function submit(SubmitReviewsRequest $request): JsonResponse
    {
        $user = $request->user();
        $results = $this->reviews->submit($user, $request->validated('events'));

        return response()->json(['data' => $results, 'meta' => ['counts' => $this->reviews->counts($user, $this->reviews->today())]]);
    }

    public function practiceResults(PracticeResultsRequest $request): JsonResponse
    {
        $due = $this->reviews->applyPractice($request->user(), $request->validated('results'));

        return response()->json(['data' => ['due' => $due]]);
    }

    public function progress(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->progress->progress($request->user())]);
    }
}
