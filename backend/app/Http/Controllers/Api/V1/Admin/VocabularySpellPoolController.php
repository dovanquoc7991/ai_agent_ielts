<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\SpellPoolEntryRequest;
use App\Http\Resources\Api\V1\Admin\AdminSpellPoolResource;
use App\Models\SpellPoolEntry;
use App\Services\Spelling\SpellPoolAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Admin management of the Spelling Lab pools (list, create, edit, enable/disable via `enabled`). */
class VocabularySpellPoolController extends Controller
{
    public function __construct(private readonly SpellPoolAdminService $pool) {}

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = SpellPoolEntry::query();
        if (isset($v['category'])) {
            $query->where('category', $v['category']);
        }
        if (isset($v['enabled'])) {
            $query->where('enabled', filter_var($v['enabled'], FILTER_VALIDATE_BOOLEAN));
        }
        if ($term = $request->like('q')) {
            $query->where('value', 'like', $term);
        }

        return AdminSpellPoolResource::collection($query->orderBy('category')->orderBy('value')->paginate($request->perPage())->withQueryString());
    }

    public function store(SpellPoolEntryRequest $request): JsonResponse
    {
        return (new AdminSpellPoolResource($this->pool->create($request->validated(), $request->user(), $request)))->response()->setStatusCode(201);
    }

    public function update(SpellPoolEntryRequest $request, string $publicId): AdminSpellPoolResource
    {
        $entry = SpellPoolEntry::query()->where('public_id', $publicId)->firstOrFail();

        return new AdminSpellPoolResource($this->pool->update($entry, $request->validated(), $request->user(), $request));
    }
}
