<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Services\Gamification\BadgeService;
use App\Services\Gamification\QuestService;
use App\Services\Vocabulary\SrsScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Badges (earned and locked) and today's quests of the signed-in learner (GAM-24). Read-only. */
class AchievementController extends Controller
{
    public function __construct(private readonly BadgeService $badges, private readonly QuestService $quests) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['data' => [
            'badges' => $this->badges->list($user),
            'quests' => ['date' => CarbonImmutable::now(SrsScheduler::timezone())->toDateString(), 'items' => $this->quests->current($user, 'day')],
        ]]);
    }
}
