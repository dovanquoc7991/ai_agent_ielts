<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\CourseRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminCourseResource;
use App\Models\Course;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** Admin CRUD of courses and their sessions (ADR-019, DRAFT). DELETE is a soft delete. */
class CourseController extends Controller
{
    public function __construct(private readonly ScheduleAdminService $courses) {}

    private function find(string $publicId): Course
    {
        return Course::query()->where('public_id', $publicId)->firstOrFail();
    }

    private function resource(Course $course): AdminCourseResource
    {
        return new AdminCourseResource($course->load('sessions')->loadCount('enrollments'));
    }

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = Course::query()->with('sessions')->withCount('enrollments');
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('description', 'like', $term));
        }

        return AdminCourseResource::collection($query->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminCourseResource
    {
        return $this->resource($this->find($publicId));
    }

    public function store(CourseRequest $request): JsonResponse
    {
        $course = $this->courses->createCourse($request->payload(), $request->user(), $request);

        return $this->resource($course)->response()->setStatusCode(201);
    }

    public function update(CourseRequest $request, string $publicId): AdminCourseResource
    {
        return $this->resource($this->courses->updateCourse($this->find($publicId), $request->payload(), $request->user(), $request));
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $this->courses->deleteCourse($this->find($publicId), $request->user(), $request);

        return response()->json(null, 204);
    }
}
