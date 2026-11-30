<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ContactMessage;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ContactMessage */
class AdminContactMessageResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $m = $this->resource;

        return [
            'id' => $m->id,
            'name' => $m->name,
            'email' => $m->email,
            'phone' => $m->phone,
            'subject' => $m->subject,
            'message' => $m->message,
            'status' => $m->status->value,
            'handled' => in_array($m->status->value, ['REPLIED', 'SPAM'], true),
            'user' => $m->relationLoaded('user') ? Fmt::user($m->user) : null,
            'ip_address' => $m->ip_address,
            'created_at' => $m->created_at?->toIso8601String(),
            'updated_at' => $m->updated_at?->toIso8601String(),
        ];
    }
}
