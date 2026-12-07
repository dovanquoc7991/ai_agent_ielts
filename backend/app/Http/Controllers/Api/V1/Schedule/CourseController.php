<?php

namespace App\Http\Controllers\Api\V1\Schedule;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Services\Schedule\ScheduleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Learner course catalog and enroll/leave (ADR-019, DRAFT). Only PUBLISHED courses exist for learners. */
class CourseController extends Controller
{
    public function __construct(private readonly ScheduleService $schedule) {}

    public function index(Request $request): JsonResponse
    {
        $uid = $request->user()->id;
        $courses = Course::query()->published()
            ->withCount('sessions')
            ->withMin(['sessions as next_session_at' => fn ($q) => $q->where('starts_at', '>=', now())], 'starts_at')
            ->withExists(['enrollments as enrolled' => fn ($q) => $q->where('user_id', $uid)])
            ->orderBy('title')->orderBy('id')->get();

        return response()->json(['data' => $courses->map(fn (Course $c) => [
            'id' => $c->public_id,
            'title' => $c->title,
            'description' => $c->description,
            'enrolled' => (bool) $c->enrolled,
            'sessions_count' => (int) $c->sessions_count,
            'next_session_at' => $c->next_session_at !== null ? Carbon::parse($c->next_session_at)->toIso8601String() : null,
        ])->values()])->header('Cache-Control', 'no-store, private');
    }

    public function enroll(Request $request, string $id): JsonResponse
    {
        $this->schedule->enroll($request->user(), $this->find($id));

        return response()->json(null, 204);
    }

    public function leave(Request $request, string $id): JsonResponse
    {
        // Leaving is allowed in any status (a draft or archived course must not trap a learner); deleted courses are 404.
        $this->schedule->leave($request->user(), $this->find($id, publishedOnly: false));

        return response()->json(null, 204);
    }

    private function find(string $id, bool $publishedOnly = true): Course
    {
        return Course::query()->when($publishedOnly, fn ($q) => $q->published())->where('public_id', $id)->firstOrFail();
    }
}
