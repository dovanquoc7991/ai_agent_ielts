<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OverviewController extends Controller
{
    private const RANGES = ['today', '7d', '30d', '90d', 'all'];

    public function __invoke(Request $request): JsonResponse
    {
        $v = $request->validate(['range' => ['sometimes', 'in:'.implode(',', self::RANGES)]]);
        $range = $v['range'] ?? '30d';
        $from = match ($range) {
            'today' => now()->startOfDay(),
            '7d' => now()->subDays(7),
            '30d' => now()->subDays(30),
            '90d' => now()->subDays(90),
            default => null,
        };
        $users = User::query();
        $newUsers = clone $users;
        if ($from !== null) {
            $newUsers->where('created_at', '>=', $from);
        }

        return response()->json(['data' => [
            'range' => $range,
            'from' => $from?->toIso8601String(),
            'to' => now()->toIso8601String(),
            'users' => ['total' => $users->count(), 'new_in_range' => $newUsers->count()],
        ]]);
    }
}
