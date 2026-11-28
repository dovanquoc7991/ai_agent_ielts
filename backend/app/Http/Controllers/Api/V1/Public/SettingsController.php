<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Models\WebsiteSetting;
use Illuminate\Http\JsonResponse;

class SettingsController extends Controller
{
    public function __invoke(): JsonResponse
    {
        // Only is_public keys are ever exposed. Empty map must serialize as {}.
        return response()->json(['data' => (object) WebsiteSetting::publicMap()]);
    }
}
