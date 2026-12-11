<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\Gamification\GamificationOverview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** XP, level, aura, quests and badges of the signed-in learner. Everything is computed for that user only. */
class GamificationController extends Controller
{
    public function __construct(private readonly GamificationOverview $overview) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->overview->show($request->user())]);
    }

    public function level(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->overview->level($request->user())]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'show_aura' => [$request->has('title_key') ? 'sometimes' : 'required', 'boolean'],
            'title_key' => ['sometimes', 'nullable', 'string', 'max:40'],
        ]);
        if (array_key_exists('show_aura', $data)) {
            $this->overview->setShowAura($request->user(), (bool) $data['show_aura']);
        }
        if ($request->has('title_key')) {
            $this->overview->setTitle($request->user(), $data['title_key'] ?? null);
        }

        return response()->json(['data' => $this->overview->level($request->user())]);
    }
}
