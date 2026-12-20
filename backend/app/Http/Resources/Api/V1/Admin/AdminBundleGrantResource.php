<?php

namespace App\Http\Resources\Api\V1\Admin;

use App\Models\ExamBundleGrant;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ExamBundleGrant */
class AdminBundleGrantResource extends JsonResource
{
    public static function status(ExamBundleGrant $g): string
    {
        return match (true) {
            $g->revoked_at !== null => 'REVOKED',
            $g->expires_at <= now() => 'EXPIRED',
            default => 'ACTIVE',
        };
    }

    public function toArray(Request $request): array
    {
        $g = $this->resource;

        return [
            'id' => $g->id,
            'user' => $this->whenLoaded('user', fn () => ['id' => $g->user->id, 'name' => $g->user->name, 'email' => $g->user->email]),
            'source' => $g->source->value, 'status' => self::status($g),
            'starts_at' => $g->starts_at->toIso8601String(), 'expires_at' => $g->expires_at->toIso8601String(),
            'revoked_at' => $g->revoked_at?->toIso8601String(), 'created_at' => $g->created_at?->toIso8601String(),
        ];
    }
}
