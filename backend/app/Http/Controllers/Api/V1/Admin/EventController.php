<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\EventStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\EventRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminEventResource;
use App\Models\Event;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Admin CRUD of schedule events (ADR-019, DRAFT). */
class EventController extends Controller
{
    private const AUDIT_FIELDS = ['title', 'description', 'starts_at', 'ends_at', 'all_day', 'status'];

    private function find(string $publicId): Event
    {
        return Event::query()->where('public_id', $publicId)->firstOrFail();
    }

    private function snap(Event $e): array
    {
        $out = [];
        foreach ($e->only(self::AUDIT_FIELDS) as $k => $v) {
            $out[$k] = $v instanceof \BackedEnum ? $v->value : ($v instanceof \DateTimeInterface ? $v->format('c') : $v);
        }

        return $out;
    }

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = Event::query();
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if (! empty($v['from'])) {
            $query->where('starts_at', '>=', Carbon::parse($v['from'])->setTimezone(config('app.timezone')));
        }
        if (! empty($v['to'])) {
            $query->where('starts_at', '<=', Carbon::parse($v['to'])->setTimezone(config('app.timezone')));
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('title', 'like', $term)->orWhere('description', 'like', $term));
        }

        return AdminEventResource::collection($query->orderByDesc('starts_at')->orderByDesc('id')->paginate($request->perPage())->withQueryString());
    }

    public function show(string $publicId): AdminEventResource
    {
        return new AdminEventResource($this->find($publicId));
    }

    public function store(EventRequest $request): JsonResponse
    {
        $event = DB::transaction(function () use ($request) {
            $event = new Event($request->payload() + ['status' => 'ACTIVE', 'created_by' => $request->user()->id]);
            $event->forceFill(['schedule_changed_at' => now()])->save();
            AuditLogger::recordFor('event.created', $event, $request->user(), $this->snap($event->refresh()), request: $request);

            return $event;
        });

        return (new AdminEventResource($event))->response()->setStatusCode(201);
    }

    public function update(EventRequest $request, string $publicId): AdminEventResource
    {
        $event = $this->find($publicId);
        DB::transaction(function () use ($event, $request) {
            $before = $this->snap($event);
            $event->fill($request->payload());
            // A re-activated event counts as new, so "before" notices that passed while it was cancelled stay out.
            if ($event->isDirty(['starts_at', 'ends_at']) || ($event->isDirty('status') && $event->status === EventStatus::ACTIVE)) {
                $event->forceFill(['schedule_changed_at' => now()]);
            }
            $event->save();
            AuditLogger::recordFor('event.updated', $event, $request->user(), $this->snap($event->refresh()), $before, $request);
        });

        return new AdminEventResource($event);
    }

    public function destroy(AdminActionRequest $request, string $publicId): JsonResponse
    {
        $event = $this->find($publicId);
        DB::transaction(function () use ($event, $request) {
            $before = $this->snap($event);
            $event->delete();
            AuditLogger::recordFor('event.deleted', $event, $request->user(), [], $before, $request);
        });

        return response()->json(null, 204);
    }
}
