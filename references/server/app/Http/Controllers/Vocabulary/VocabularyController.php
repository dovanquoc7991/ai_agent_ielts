<?php

namespace App\Http\Controllers\Vocabulary;

use App\Http\Controllers\Controller;
use App\Models\Vocabulary;
use App\Services\Vocabulary\VocabularyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Student-facing vocabulary endpoints (any authenticated user, published entries only).
 */
class VocabularyController extends Controller
{
    public function __construct(private readonly VocabularyService $service)
    {
    }

    public function topics(): JsonResponse
    {
        return response()->json($this->service->topics());
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'topic' => ['nullable', 'string', 'max:255'],
            'level' => ['nullable', 'string'],
            'type' => ['nullable', 'string'],
            'progress' => ['nullable', 'in:learned,favorite,new'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1'],
        ]);

        if (!empty($filters['level'])) {
            $filters['level'] = strtoupper($filters['level']);
        }

        $perPage = min(60, max(1, (int) ($filters['per_page'] ?? 12)));

        return response()->json($this->service->studentPaginate($request->user(), $filters, $perPage));
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json($this->service->studentDetail($request->user(), $id));
    }

    public function updateState(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'is_learned' => ['sometimes', 'nullable', 'boolean'],
            'is_favorite' => ['sometimes', 'nullable', 'boolean'],
        ]);

        return response()->json($this->service->updateState($request->user(), $id, $data));
    }

    public function favoriteExample(Request $request, int $exampleId): JsonResponse
    {
        $data = $request->validate([
            'is_favorite' => ['required', 'boolean'],
        ]);

        return response()->json(
            $this->service->setExampleFavorite($request->user(), $exampleId, (bool) $data['is_favorite'])
        );
    }
}
