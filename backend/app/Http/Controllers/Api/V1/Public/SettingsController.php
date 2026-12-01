<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Enums\SocialProvider;
use App\Http\Controllers\Controller;
use App\Models\WebsiteSetting;
use App\Services\Admin\LogoService;
use Illuminate\Http\JsonResponse;

class SettingsController extends Controller
{
    public function __invoke(): JsonResponse
    {
        // Only is_public keys are ever exposed.
        $map = WebsiteSetting::publicMap();
        if (array_key_exists('logo_path', $map)) {
            // Absolute URL of the uploaded logo (null when none); computed per request, never cached.
            $map['logo_url'] = LogoService::url(is_string($map['logo_path']) ? $map['logo_path'] : null);
        }

        // Computed from config, never stored or cached: providers whose OAuth credentials are set (ADR-012).
        $map['social_providers'] = SocialProvider::configured();

        return response()->json(['data' => (object) $map]);
    }
}
