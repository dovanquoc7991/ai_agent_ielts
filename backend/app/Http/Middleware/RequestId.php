<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class RequestId
{
    public function handle(Request $request, Closure $next): Response
    {
        $incoming = (string) $request->header('X-Request-Id', '');
        // Accept only a safe, bounded inbound id (log injection guard); otherwise generate a ULID. Max 36 characters
        // so the echoed id is exactly what the audit log stores and can be searched by.
        $id = preg_match('/^[A-Za-z0-9._-]{8,36}$/', $incoming) ? $incoming : (string) Str::ulid();

        $request->attributes->set('request_id', $id);
        Log::withContext(['request_id' => $id]);

        $response = $next($request);
        $response->headers->set('X-Request-Id', $id);

        return $response;
    }
}
