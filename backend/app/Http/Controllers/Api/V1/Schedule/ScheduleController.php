<?php

namespace App\Http\Controllers\Api\V1\Schedule;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Schedule\MarkNotificationsReadRequest;
use App\Http\Requests\Api\V1\Schedule\ScheduleRangeRequest;
use App\Services\Schedule\NotificationFeedService;
use App\Services\Schedule\ScheduleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Learner schedule and derived notifications (ADR-019, DRAFT). Everything is scoped to the signed-in user. */
class ScheduleController extends Controller
{
    public function __construct(
        private readonly ScheduleService $schedule,
        private readonly NotificationFeedService $feed,
    ) {}

    public function schedule(ScheduleRangeRequest $request): JsonResponse
    {
        $items = $this->schedule->itemsBetween($request->user(), $request->from(), $request->to());

        return response()->json(['data' => array_map(ScheduleService::present(...), $items)])
            ->header('Cache-Control', 'no-store, private');
    }

    public function notifications(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->feed->feed($request->user())])
            ->header('Cache-Control', 'no-store, private');
    }

    public function markRead(MarkNotificationsReadRequest $request): JsonResponse
    {
        if ($request->boolean('all')) {
            $this->feed->markAllRead($request->user());
        } else {
            $this->feed->markRead($request->user(), $request->validated('keys'));
        }

        return response()->json(null, 204);
    }
}
