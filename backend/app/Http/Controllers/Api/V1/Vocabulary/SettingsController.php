<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\SettingsRequest;
use App\Models\UserLearningSetting;
use App\Services\Vocabulary\UserWordService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Learner learning settings (daily new cards, accent, Vietnamese hints, sound, speech rate). */
class SettingsController extends Controller
{
    public function __construct(private readonly UserWordService $words) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->present($this->words->settings($request->user()))]);
    }

    public function update(SettingsRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->present($this->words->updateSettings($request->user(), $request->validated()))]);
    }

    private function present(UserLearningSetting $s): array
    {
        return [
            'daily_new_cards' => (int) $s->daily_new_cards,
            'accent' => $s->accent,
            'show_vi' => (bool) $s->show_vi,
            'sound' => (bool) $s->sound,
            'speech_rate' => (float) $s->speech_rate,
        ];
    }
}
