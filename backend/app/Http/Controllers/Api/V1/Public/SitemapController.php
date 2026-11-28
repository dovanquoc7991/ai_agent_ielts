<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Models\Package;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

class SitemapController extends Controller
{
    private function packages()
    {
        return Package::query()->public()->orderBy('display_order')->orderBy('id')->get(['slug', 'updated_at']);
    }

    public function data(): JsonResponse
    {
        return response()->json(['data' => [
            'static_routes' => config('site.static_routes'),
            'packages' => $this->packages()->map(fn ($p) => [
                'slug' => $p->slug, 'updated_at' => $p->updated_at?->toIso8601String(),
            ])->values(),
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
        foreach ($this->packages() as $p) {
            $xml .= '  <url><loc>'.$e($base.'/packages/'.$p->slug).'</loc>'
                .($p->updated_at ? '<lastmod>'.$p->updated_at->toIso8601String().'</lastmod>' : '').'</url>'."\n";
        }

        return response($xml.'</urlset>'."\n", 200, [
            'Content-Type' => 'application/xml; charset=UTF-8',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }
}
