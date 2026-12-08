<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\SaveWordRequest;
use App\Http\Requests\Api\V1\Vocabulary\UpdateMyWordRequest;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\UserWordResource;
use App\Services\Vocabulary\UserWordService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The signed-in learner's saved words. Another user's id is 404. */
class MyWordController extends Controller
{
    public function __construct(private readonly UserWordService $words) {}

    public function index(VocabularyListRequest $request): JsonResponse
    {
        $user = $request->user();
        $page = $this->words->paginate($user, $request->validated(), $request->perPage());

        return UserWordResource::collection($page)->additional(['counts' => $this->words->counts($user)])->response();
    }

    public function store(SaveWordRequest $request): JsonResponse
    {
        [$row, $restored] = $this->words->save($request->user(), $request->validated());

        return (new UserWordResource($row))->additional(['restored' => $restored])->response()->setStatusCode($restored ? 200 : 201);
    }

    public function update(UpdateMyWordRequest $request, string $id): UserWordResource
    {
        $row = $this->words->find($request->user(), $id);

        return new UserWordResource($this->words->update($row, $request->validated()));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $this->words->delete($this->words->find($request->user(), $id));

        return response()->json(null, 204);
    }
}
