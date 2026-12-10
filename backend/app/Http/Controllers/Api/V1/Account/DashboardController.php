<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Services\Entitlements\PlanService;
use App\Services\Vocabulary\VocabularyProgressService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function overview(Request $request, PlanService $plans, VocabularyProgressService $vocabulary): JsonResponse
    {
        return response()->json(['data' => [
            'plan' => $plans->quota($request->user()),
            'vocabulary' => $vocabulary->dashboard($request->user()),
        ]]);
    }
}
