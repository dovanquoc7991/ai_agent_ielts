<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\VocabWordStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyStatusRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyWordRequest;
use App\Http\Resources\Api\V1\Admin\AdminVocabWordResource;
use App\Models\VocabWord;
use App\Services\Vocabulary\VocabularyText;
use App\Services\Vocabulary\WordAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Admin CRUD and status workflow of word bank entries (VT-1, DRAFT). There is no delete: ARCHIVED is the removal state. */
class VocabularyWordController extends Controller
{
    public function __construct(private readonly WordAdminService $words) {}

    private function find(string $publicId): VocabWord
    {
        return VocabWord::query()->where('public_id', $publicId)->firstOrFail();
    }

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = VocabWord::query()->with('topics')->withCount('senses');
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if (isset($v['cefr'])) {
            $query->where('cefr', $v['cefr']);
        }
        if (isset($v['pos'])) {
            $query->where('pos', VocabularyText::pos($v['pos']));
        }
        if (isset($v['topic'])) {
            $query->whereHas('topics', fn ($q) => $q->where('slug', $v['topic']));
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('headword', 'like', $term)->orWhere('headword_key', 'like', $term));
        }

        return AdminVocabWordResource::collection($query->orderBy('headword_key')->orderBy('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminVocabWordResource
    {
        return new AdminVocabWordResource($this->find($publicId)->load(['senses', 'topics']));
    }

    public function store(VocabularyWordRequest $request): JsonResponse
    {
        $word = $this->words->create($request->payload(), $request->user(), $request);

        return (new AdminVocabWordResource($word))->response()->setStatusCode(201);
    }

    public function update(VocabularyWordRequest $request, string $publicId): AdminVocabWordResource
    {
        return new AdminVocabWordResource($this->words->update($this->find($publicId), $request->payload(), $request->user(), $request));
    }

    public function status(VocabularyStatusRequest $request, string $publicId): AdminVocabWordResource
    {
        $to = VocabWordStatus::from($request->validated('status'));

        return new AdminVocabWordResource($this->words->transition($this->find($publicId), $to, $request->user(), $request));
    }
}
