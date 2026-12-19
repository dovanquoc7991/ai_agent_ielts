<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyWordBankRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyWordRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyWordsBulkRequest;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Vocabulary\PackService;
use App\Services\Vocabulary\TopicWordService;
use Illuminate\Http\JsonResponse;

/** Add, change and delete one word of an IELTS vocabulary topic. */
class VocabularyWordController extends Controller
{
    public function __construct(private readonly TopicWordService $topics, private readonly PackService $packs) {}

    /** Search of the word bank for the station picker (50 per page at most). */
    public function bank(VocabularyWordBankRequest $request): JsonResponse
    {
        $pack = $request->validated('pack');

        return response()->json($this->packs->bank(
            $request->like('q'), $request->validated('type'), $pack ? $this->packs->findPack($pack) : null,
            $request->boolean('not_in_pack'), $request->perPage(20), max(1, (int) $request->input('page', 1)),
        ));
    }

    public function store(VocabularyWordRequest $request, string $slug): JsonResponse
    {
        $topic = VocabTopic::query()->where('slug', $slug)->firstOrFail();
        $word = $this->topics->add($topic, $request->level(), $request->word(), $request->user(), $request);

        return response()->json(['data' => $this->topics->present($word)], 201);
    }

    /** Adds up to 30 reviewed words; words that exist already are skipped and reported. */
    public function storeMany(VocabularyWordsBulkRequest $request, string $slug): JsonResponse
    {
        $topic = VocabTopic::query()->where('slug', $slug)->firstOrFail();

        return response()->json(['data' => $this->topics->addMany($topic, $request->words(), $request->user(), $request)], 201);
    }

    public function update(VocabularyWordRequest $request, string $publicId): JsonResponse
    {
        $word = $this->topics->update($this->find($publicId), $request->level(), $request->word(), $request->user(), $request);

        return response()->json(['data' => $this->topics->present($word)]);
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->topics->delete($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }

    private function find(string $publicId): VocabWord
    {
        return VocabWord::query()->where('public_id', $publicId)->firstOrFail();
    }
}
