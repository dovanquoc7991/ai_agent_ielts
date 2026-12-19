<?php

namespace App\Http\Controllers\Vocabulary;

use App\Http\Controllers\Controller;
use App\Models\Vocabulary;
use App\Models\VocabularyExample;
use App\Services\Vocabulary\VocabularyPresenter;
use App\Services\Vocabulary\VocabularyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminVocabularyController extends Controller
{
    public function __construct(private readonly VocabularyService $service)
    {
    }

    public function index(Request $request): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'type' => ['nullable', 'string'],
            'level' => ['nullable', 'string'],
            'status' => ['nullable', 'string'],
            'creation_mode' => ['nullable', 'string'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1'],
        ]);

        $perPage = min(100, max(1, (int) ($filters['per_page'] ?? 10)));

        return response()->json($this->service->adminPaginate($filters, $perPage));
    }

    public function store(Request $request): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $data = $this->validatePayload($request);
        $vocabulary = $this->service->create($data, $request->user());

        return response()->json(VocabularyPresenter::detail($vocabulary), 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $vocabulary = Vocabulary::with('examples')->findOrFail($id);

        return response()->json(VocabularyPresenter::detail($vocabulary));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $vocabulary = Vocabulary::findOrFail($id);
        $data = $this->validatePayload($request);

        return response()->json(VocabularyPresenter::detail($this->service->update($vocabulary, $data)));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        Vocabulary::findOrFail($id)->delete();

        return response()->json(null, 204);
    }

    public function updateStatus(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $vocabulary = Vocabulary::findOrFail($id);
        $data = $request->validate([
            'status' => ['required', Rule::in(Vocabulary::STATUSES)],
        ]);

        return response()->json(VocabularyPresenter::detail($this->service->updateStatus($vocabulary, $data['status'])));
    }

    private function validatePayload(Request $request): array
    {
        // Normalise "" / whitespace-only scalars to null (e.g. level: "").
        $normalized = [];
        foreach (['term', 'type', 'ipa', 'part_of_speech', 'definition_en', 'meaning_vi', 'level', 'topic', 'usage_note', 'creation_mode', 'status'] as $field) {
            $value = $request->input($field);
            if (is_string($value)) {
                $value = trim($value);
                $normalized[$field] = $value === '' ? null : $value;
            }
        }
        if (isset($normalized['level'])) {
            $normalized['level'] = strtoupper($normalized['level']);
        }
        $request->merge($normalized);

        $stringList = ['nullable', 'array', 'max:50'];
        $stringItem = ['nullable', 'string', 'max:255'];

        return $request->validate([
            'term' => ['required', 'string', 'max:255'],
            'type' => ['nullable', Rule::in(Vocabulary::TYPES)],
            'ipa' => ['nullable', 'string', 'max:255'],
            'part_of_speech' => ['nullable', 'string', 'max:255'],
            'definition_en' => ['nullable', 'string', 'max:5000'],
            'meaning_vi' => ['nullable', 'string', 'max:5000'],
            'level' => ['nullable', Rule::in(Vocabulary::LEVELS)],
            'topic' => ['nullable', 'string', 'max:255'],
            'synonyms' => $stringList,
            'synonyms.*' => $stringItem,
            'antonyms' => $stringList,
            'antonyms.*' => $stringItem,
            'collocations' => $stringList,
            'collocations.*' => $stringItem,
            'related_phrases' => $stringList,
            'related_phrases.*' => $stringItem,
            'usage_note' => ['nullable', 'string', 'max:5000'],
            'creation_mode' => ['nullable', Rule::in(Vocabulary::CREATION_MODES)],
            'status' => ['nullable', Rule::in(Vocabulary::STATUSES)],
            'examples' => ['nullable', 'array', 'max:30'],
            'examples.*' => ['array'],
            'examples.*.id' => ['nullable', 'integer'],
            // Blank sentences are allowed here and skipped when saving.
            'examples.*.sentence' => ['nullable', 'string', 'max:2000'],
            'examples.*.translation_vi' => ['nullable', 'string', 'max:2000'],
            'examples.*.highlight' => ['nullable', 'string', 'max:255'],
            'examples.*.source' => ['nullable', Rule::in(VocabularyExample::SOURCES)],
        ]);
    }

    private function adminOnly(Request $request): ?JsonResponse
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        return null;
    }
}
