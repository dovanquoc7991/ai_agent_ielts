<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Enums\DeckStepKind;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\CompleteStepRequest;
use App\Http\Resources\Api\V1\Vocabulary\DeckResource;
use App\Services\Vocabulary\DeckStepService;
use App\Services\Vocabulary\UserDeckService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** IELTS vocabulary roadmap (DRAFT): the stages with the learner's own progress, and finishing a practice step. */
class DeckStepController extends Controller
{
    public function __construct(private readonly DeckStepService $steps) {}

    public function roadmap(Request $request): JsonResponse
    {
        $map = $this->steps->roadmap($request->user());
        $map['current_level'] = $map['current_level']->value;
        $map['levels'] = $map['levels']->map(fn ($l) => [
            'level' => $l['level']->value,
            'steps_done' => $l['steps_done'],
            'steps_total' => $l['steps_total'],
            'percent' => $l['percent'],
            'stages' => $l['stages']->map(fn ($s) => (new DeckResource($s['deck']))->resolve($request) + [
                'title_vi' => $s['deck']->titleVi(),
            ] + $s['progress'])->all(),
        ])->all();

        return response()->json(['data' => $map]);
    }

    public function store(CompleteStepRequest $request, string $id, UserDeckService $decks): JsonResponse
    {
        $user = $request->user();
        $deck = $decks->findVisible($user, $id);
        abort_if($deck->owner_user_id !== null, 404); // only system decks have steps
        $v = $request->validated();

        return response()->json(['data' => $this->steps->complete(
            $user, $deck, (int) $deck->getAttribute('word_count'), DeckStepKind::from($v['kind']), (int) $v['number'], (int) $v['correct'], (int) $v['total'],
        )]);
    }
}
