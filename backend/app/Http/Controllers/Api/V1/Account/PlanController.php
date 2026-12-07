<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Services\Entitlements\PlanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** `GET /me/plan`: the signed-in user's plan tier and monthly exam quotas (ADR-018). */
class PlanController extends Controller
{
    public function __invoke(Request $request, PlanService $plans): JsonResponse
    {
        return response()->json(['data' => $plans->quota($request->user())]);
    }
}
