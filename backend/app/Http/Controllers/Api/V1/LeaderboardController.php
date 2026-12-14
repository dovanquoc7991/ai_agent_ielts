<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\Account\AvatarImageService;
use App\Services\Gamification\LeaderboardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** XP boards (ADR-021). */
class LeaderboardController extends Controller
{
    public function __construct(private readonly LeaderboardService $leaderboard) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['period' => ['sometimes', 'string', Rule::in(['day', 'week', 'all'])]]);

        return response()->json(['data' => $this->leaderboard->board($request->user(), $data['period'] ?? 'week')]);
    }

    public function lastWeek(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->leaderboard->lastWeek($request->user())]);
    }

    public function avatar(string $key, AvatarImageService $images): StreamedResponse
    {
        return $images->response($this->leaderboard->avatarPath($key));
    }
}
