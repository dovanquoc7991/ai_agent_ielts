<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Vocabulary\VocabGroupResource;
use App\Http\Resources\Api\V1\Vocabulary\VocabJourneyResource;
use App\Http\Resources\Api\V1\Vocabulary\VocabPackResource;
use App\Services\Vocabulary\DeckStepService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Learner navigation of vocabulary types > packs > journey (stations). Read-only, no input beyond route slugs. */
class VocabGroupController extends Controller
{
    public function __construct(private readonly DeckStepService $steps) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => VocabGroupResource::collection($this->steps->groups($request->user()))->resolve($request)]);
    }

    public function packs(Request $request, string $type): JsonResponse
    {
        $r = $this->steps->packs($request->user(), $type);

        return response()->json(['data' => [
            'group' => ['slug' => $r['group']->slug, 'name' => $r['group']->name_en, 'name_vi' => $r['group']->name_vi],
            'current_pack' => $r['current_pack'],
            'packs' => VocabPackResource::collection($r['packs'])->resolve($request),
        ]]);
    }

    public function journey(Request $request, string $type, string $pack): JsonResponse
    {
        return response()->json(['data' => (new VocabJourneyResource($this->steps->journey($request->user(), $type, $pack)))->resolve($request)]);
    }
}
