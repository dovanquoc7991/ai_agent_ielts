<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;

/** Read-only. There is deliberately no write route for audit_logs. */
class AuditLogController extends Controller
{
    private function present(AuditLog $a): array
    {
        return [
            'id' => $a->id,
            'action' => $a->action,
            'actor' => $a->actor ? ['id' => $a->actor->id, 'name' => $a->actor->name, 'email' => $a->actor->email] : null,
            'actor_role' => $a->actor_role,
            'subject' => ['type' => $a->subject_type, 'id' => $a->subject_id],
            'before' => $a->before,
            'after' => $a->after,
            'ip_address' => $a->ip_address,
            'user_agent' => $a->user_agent,
            'request_id' => $a->request_id,
            'created_at' => $a->created_at?->toIso8601String(),
        ];
    }

    public function index(ListRequest $request): JsonResponse
    {
        $v = $request->validated();
        $query = AuditLog::query()->with('actor');

        if (isset($v['action'])) {
            // `payment.*` matches a family; otherwise exact. LIKE wildcards in the input are escaped (not removed),
            // so action names with underscores such as `auth.login_failed*` still match.
            str_contains($v['action'], '*')
                ? $query->where('action', 'like', str_replace('*', '%', addcslashes($v['action'], '%_\\')))
                : $query->where('action', $v['action']);
        }
        foreach (['actor_id', 'subject_type', 'subject_id', 'request_id'] as $f) {
            if (isset($v[$f])) {
                $query->where($f, $v[$f]);
            }
        }
        if (isset($v['from'])) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if (isset($v['to'])) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('action', 'like', $term)->orWhere('ip_address', 'like', $term));
        }
        $page = $query->orderByDesc('id')->paginate($request->perPage(25, 100))->withQueryString();

        return response()->json([
            'data' => $page->getCollection()->map(fn ($a) => $this->present($a))->values(),
            'links' => ['first' => $page->url(1), 'last' => $page->url($page->lastPage()), 'prev' => $page->previousPageUrl(), 'next' => $page->nextPageUrl()],
            'meta' => ['current_page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total(), 'last_page' => $page->lastPage()],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        return response()->json(['data' => $this->present(AuditLog::query()->with('actor')->findOrFail($id))]);
    }
}
