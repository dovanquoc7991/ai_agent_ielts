<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\AiSettingsRequest;
use App\Http\Requests\Api\V1\Admin\AiSettingsTestRequest;
use App\Services\Admin\AiSettings;
use Illuminate\Http\JsonResponse;

class AiSettingsController extends Controller
{
    public function __construct(private readonly AiSettings $settings) {}

    public function show(AdminActionRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->settings->present()]);
    }

    public function update(AiSettingsRequest $request): JsonResponse
    {
        $this->settings->update($request->validated(), $request->user(), $request);

        return response()->json(['data' => $this->settings->present()]);
    }

    public function test(AiSettingsTestRequest $request): JsonResponse
    {
        $provider = $request->validated('provider') ?? $this->settings->get('active_provider');
        $error = $this->settings->testConnection($provider);

        return response()->json(['data' => ['ok' => $error === null, 'provider' => $provider, 'error_code' => $error]]);
    }
}
