<?php

namespace App\Http\Controllers\Api\V1\Exams;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Exams\ExamCatalogRequest;
use App\Http\Resources\Api\V1\Exam\StudentExamResource;
use App\Services\Exams\AttemptStartService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Student catalog (no content): published, non-archived sets of the scope the attempt engine serves. */
class ExamCatalogController extends Controller
{
    public function __construct(private readonly AttemptStartService $attempts) {}

    public function index(ExamCatalogRequest $request)
    {
        $v = $request->validated();
        $query = $this->attempts->catalogQuery()->with('currentVersion.sections');
        foreach (['kind', 'skill', 'module'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if (isset($v['part'])) {
            $query->whereHas('currentVersion.sections.parts', fn ($q) => $q->where('label', 'Part '.$v['part']));
        }
        if ($term = $request->like()) {
            $query->where('title', 'like', $term);
        }
        if (($v['sort'] ?? 'title') === 'newest') {
            $query->orderByDesc('first_published_at')->orderByDesc('id');
        } else {
            $query->orderBy('title')->orderBy('id');
        }
        $page = $query->paginate($request->perPage())->withQueryString();
        $this->attempts->annotate($request->user(), $page->items());

        return StudentExamResource::collection($page);
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $set = $this->attempts->catalogQuery()->where('slug', $slug)->with('currentVersion.sections.parts.items')->firstOrFail();
        $this->attempts->annotate($request->user(), [$set], detailed: true);

        return response()->json(['data' => (new StudentExamResource($set))->detailed()]);
    }
}
