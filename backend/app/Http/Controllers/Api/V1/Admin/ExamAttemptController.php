<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminExamAttemptResource;
use App\Models\ExamAttempt;
use App\Models\ExamSet;

/** Read-only attempts of one exam set (Sprint 8 admin workflow: see that an exam is in use). No write route exists. */
class ExamAttemptController extends Controller
{
    public function index(ListRequest $request, string $publicId)
    {
        $set = ExamSet::query()->where('public_id', $publicId)->firstOrFail();
        $v = $request->validated();

        $query = ExamAttempt::query()->whereHas('version', fn ($q) => $q->where('exam_set_id', $set->id))
            ->with(['user', 'version', 'scoringRecords']);
        foreach (['status', 'mode'] as $filter) {
            if (isset($v[$filter])) {
                $query->where($filter, $v[$filter]);
            }
        }
        if (isset($v['version'])) {
            $query->whereHas('version', fn ($q) => $q->where('version', (int) $v['version']));
        }
        if ($term = $request->like('q')) {
            $query->whereHas('user', fn ($q) => $q->where('name', 'like', $term)->orWhere('email', 'like', $term));
        }

        return AdminExamAttemptResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }
}
