<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\FaqRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Models\Faq;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class FaqController extends Controller
{
    private function present(Faq $f): array
    {
        return [
            'id' => $f->id, 'question' => $f->question, 'answer' => $f->answer, 'scope' => $f->scope,
            'sort_order' => $f->sort_order, 'is_active' => $f->is_active,
            'created_at' => $f->created_at?->toIso8601String(), 'updated_at' => $f->updated_at?->toIso8601String(),
        ];
    }

    private function snap(Faq $f): array
    {
        return $f->only(['question', 'answer', 'scope', 'sort_order', 'is_active']);
    }

    public function index(ListRequest $request): JsonResponse
    {
        $v = $request->validated();
        $query = Faq::query();
        if (isset($v['scope'])) {
            $query->where('scope', $v['scope']);
        }
        if (array_key_exists('is_active', $v)) {
            $query->where('is_active', $request->boolean('is_active'));
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('question', 'like', $term)->orWhere('answer', 'like', $term));
        }
        $page = $query->orderBy('scope')->orderBy('sort_order')->orderBy('id')->paginate($request->perPage())->withQueryString();

        return response()->json([
            'data' => $page->getCollection()->map(fn ($f) => $this->present($f))->values(),
            'links' => ['first' => $page->url(1), 'last' => $page->url($page->lastPage()), 'prev' => $page->previousPageUrl(), 'next' => $page->nextPageUrl()],
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total(), 'last_page' => $page->lastPage()],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        return response()->json(['data' => $this->present(Faq::query()->findOrFail($id))]);
    }

    public function store(FaqRequest $request): JsonResponse
    {
        $faq = DB::transaction(function () use ($request) {
            $data = $request->validated();
            $data['sort_order'] ??= ((int) Faq::query()->where('scope', $data['scope'])->max('sort_order')) + 1;
            $faq = Faq::create($data + ['is_active' => true]);
            AuditLogger::recordFor('faq.created', $faq, $request->user(), $this->snap($faq->refresh()), request: $request);

            return $faq;
        });

        return response()->json(['data' => $this->present($faq)], 201);
    }

    public function update(FaqRequest $request, int $id): JsonResponse
    {
        $faq = Faq::query()->findOrFail($id);
        DB::transaction(function () use ($faq, $request) {
            $before = $this->snap($faq);
            $faq->fill($request->validated())->save();
            AuditLogger::recordFor('faq.updated', $faq, $request->user(), $this->snap($faq->refresh()), $before, $request);
        });

        return response()->json(['data' => $this->present($faq)]);
    }

    public function destroy(AdminActionRequest $request, int $id): JsonResponse
    {
        $faq = Faq::query()->findOrFail($id);
        DB::transaction(function () use ($faq, $request) {
            $before = $this->snap($faq);
            $faq->delete();
            AuditLogger::recordFor('faq.deleted', $faq, $request->user(), [], $before, $request);
        });

        return response()->json(null, 204);
    }

    /** POST /admin/faqs/reorder { ids: [3,1,2], scope? }: sort_order becomes the 1-based position in `ids`. */
    public function reorder(FaqRequest $request): JsonResponse
    {
        $ids = $request->validated('ids');
        $scope = $request->validated('scope');

        DB::transaction(function () use ($ids, $scope, $request) {
            $faqs = Faq::query()->whereIn('id', $ids)->get()->keyBy('id');
            if ($scope !== null && $faqs->contains(fn ($f) => $f->scope !== $scope)) {
                throw ValidationException::withMessages(['ids' => ['Every id must belong to the given scope.']]);
            }
            $before = $faqs->map(fn ($f) => $f->sort_order)->all();
            foreach (array_values($ids) as $i => $id) {
                $faqs[$id]->forceFill(['sort_order' => $i + 1])->save();
            }
            AuditLogger::recordFor('faq.reordered', $faqs[$ids[0]], $request->user(), ['order' => array_values($ids), 'scope' => $scope], ['sort_orders' => $before], $request);
        });

        return response()->json(['data' => Faq::query()->whereIn('id', $ids)->orderBy('sort_order')->orderBy('id')->get()->map(fn ($f) => $this->present($f))->values()]);
    }
}
