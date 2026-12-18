<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\AiSettingsKeyRequest;
use App\Http\Requests\Api\V1\Admin\AiSettingsModelsRequest;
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

    public function storeKey(AiSettingsKeyRequest $request, string $provider): JsonResponse
    {
        $this->settings->addKey($this->knownProvider($provider), (string) $request->validated('key'), $request->user(), $request);

        return response()->json(['data' => $this->settings->present()]);
    }

    public function destroyKey(AdminActionRequest $request, string $provider, string $id): JsonResponse
    {
        if (! $this->settings->removeKey($this->knownProvider($provider), $id, $request->user(), $request)) {
            abort(404);
        }

        return response()->json(['data' => $this->settings->present()]);
    }

    private function knownProvider(string $provider): string
    {
        return array_key_exists($provider, $this->settings->catalog()) ? $provider : abort(404);
    }

    public function models(AiSettingsModelsRequest $request): JsonResponse
    {
        return response()->json(['data' => $this->settings->liveModels($request->validated('provider'))]);
    }

    public function test(AiSettingsTestRequest $request): JsonResponse
    {
        $result = $this->settings->runTest(
            (string) $request->validated('prompt'),
            $request->validated('provider'),
            $request->validated('model'),
            $request->user(),
            $request,
        );

        return response()->json(['data' => $result]);
    }
}
