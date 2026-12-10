<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

class SitemapController extends Controller
{
    public function data(): JsonResponse
    {
        return response()->json(['data' => [
            'static_routes' => config('site.static_routes'),
        ]]);
    }

    public function xml(): Response
    {
        $base = config('site.frontend_url');
        $e = fn (string $s) => htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'."\n";
        foreach (config('site.static_routes') as $path) {
            $xml .= '  <url><loc>'.$e($base.$path).'</loc></url>'."\n";
        }
        return response($xml.'</urlset>'."\n", 200, [
            'Content-Type' => 'application/xml; charset=UTF-8',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }
}
