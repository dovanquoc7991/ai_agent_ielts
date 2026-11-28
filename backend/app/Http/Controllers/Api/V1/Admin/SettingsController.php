<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\SettingsRequest;
use App\Models\WebsiteSetting;
use App\Services\Admin\LogoService;
use App\Services\Admin\SettingDefinitions;
use App\Services\Admin\SettingsAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    public function __construct(private readonly SettingsAdminService $settings, private readonly LogoService $logo) {}

    public function index(Request $request): JsonResponse
    {
        $rows = WebsiteSetting::query()->orderBy('group')->orderBy('key')->get()->keyBy('key');
        // Whitelisted keys that were never seeded still show up, with their defaults.
        foreach (SettingDefinitions::all() as $key => $def) {
            $rows[$key] ??= new WebsiteSetting(['key' => $key, 'group' => $def['group'], 'value' => $def['default'], 'is_public' => $def['public']]);
        }

        return response()->json(['data' => $rows->sortBy(fn ($s) => $s->group.'.'.$s->key)->map(fn ($s) => SettingsAdminService::present($s))->values(),
            'meta' => ['logo_url' => LogoService::url($rows['logo_path']->value ?? null)]]);
    }

    public function show(Request $request, string $key): JsonResponse
    {
        $row = WebsiteSetting::query()->where('key', $key)->first();
        abort_if($row === null && SettingDefinitions::find($key) === null, 404);
        $row ??= new WebsiteSetting(['key' => $key, 'group' => SettingDefinitions::find($key)['group'], 'value' => SettingDefinitions::find($key)['default']]);

        return response()->json(['data' => SettingsAdminService::present($row)]);
    }

    /** PATCH /admin/settings (batch, atomic). */
    public function update(SettingsRequest $request): JsonResponse
    {
        $changed = $this->settings->update($request->user(), $request->values(), $request);

        return response()->json(['data' => ['changed' => $changed]]);
    }

    /** PUT /admin/settings/{key} */
    public function put(SettingsRequest $request, string $key): JsonResponse
    {
        $changed = $this->settings->update($request->user(), $request->values(), $request);
        $row = WebsiteSetting::query()->where('key', $key)->firstOrFail();

        return response()->json(['data' => SettingsAdminService::present($row), 'meta' => ['changed' => $changed !== []]]);
    }

    /** DELETE /admin/settings/{key}: reset to the default value (the row stays). */
    public function reset(AdminActionRequest $request, string $key): JsonResponse
    {
        $def = SettingDefinitions::find($key);
        abort_if($def === null || in_array($key, SettingDefinitions::READ_ONLY, true), 404);
        $this->settings->reset($request->user(), $key, $request);

        return response()->json(['data' => SettingsAdminService::present(WebsiteSetting::query()->where('key', $key)->firstOrFail())]);
    }

    /** POST /admin/settings/logo (multipart `logo`). */
    public function uploadLogo(AdminActionRequest $request): JsonResponse
    {
        $request->validate(['logo' => ['required', 'file', 'max:'.LogoService::maxKb()]]);

        return response()->json(['data' => $this->logo->store($request->user(), $request->file('logo'), $request)], 201);
    }

    /** DELETE /admin/settings/logo */
    public function removeLogo(AdminActionRequest $request): JsonResponse
    {
        $this->logo->remove($request->user(), $request);

        return response()->json(['data' => ['logo_path' => null, 'logo_url' => null]]);
    }
}
