<?php

namespace App\Http\Controllers\Api\V1\Vocabulary;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Vocabulary\VocabularyListRequest;
use App\Http\Resources\Api\V1\Vocabulary\TopicResource;
use App\Http\Resources\Api\V1\Vocabulary\WordDetailResource;
use App\Http\Resources\Api\V1\Vocabulary\WordResource;
use App\Services\Vocabulary\WordBankService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Learner browse of the PUBLISHED word bank (VT-1, DRAFT). */
class WordBankController extends Controller
{
    public function __construct(private readonly WordBankService $bank) {}

    public function topics(): AnonymousResourceCollection
    {
        return TopicResource::collection($this->bank->topics());
    }

    public function index(VocabularyListRequest $request): AnonymousResourceCollection
    {
        return WordResource::collection($this->bank->paginate($request->user(), $request->validated(), $request->perPage()));
    }

    public function show(Request $request, string $publicId): WordDetailResource
    {
        return new WordDetailResource($this->bank->find($request->user(), $publicId));
    }
}
