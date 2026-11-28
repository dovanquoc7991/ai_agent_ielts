<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\ContactStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ContactStatusRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminContactMessageResource;
use App\Models\ContactMessage;
use App\Support\AuditLogger;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;

class ContactMessageController extends Controller
{
    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = ContactMessage::query()->with('user');
        if (isset($v['status'])) {
            $query->where('status', $v['status']);
        }
        if (isset($v['from'])) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if (isset($v['to'])) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('email', 'like', $term)->orWhere('name', 'like', $term)
                ->orWhere('subject', 'like', $term)->orWhere('message', 'like', $term));
        }
        $query->orderByDesc('created_at')->orderByDesc('id');

        return AdminContactMessageResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(int $id): AdminContactMessageResource
    {
        return new AdminContactMessageResource(ContactMessage::query()->with('user')->findOrFail($id));
    }

    /** PATCH /admin/contact-messages/{id} { status: NEW|READ|REPLIED|SPAM } ("handled" = REPLIED or SPAM). */
    public function update(ContactStatusRequest $request, int $id): AdminContactMessageResource
    {
        $message = ContactMessage::query()->with('user')->findOrFail($id);
        $new = ContactStatus::from($request->validated('status'));

        if ($message->status !== $new) {
            DB::transaction(function () use ($message, $new, $request) {
                $before = ['status' => $message->status->value];
                $message->forceFill(['status' => $new])->save();
                AuditLogger::recordFor('contact_message.status_changed', $message, $request->user(), ['status' => $new->value], $before, $request);
            });
        }

        return new AdminContactMessageResource($message);
    }
}
