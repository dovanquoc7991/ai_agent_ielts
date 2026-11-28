<?php

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    // Explicit origins only: wildcard is not allowed together with credentials.
    'allowed_origins' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'))
    ))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => [
        'Content-Type', 'Accept', 'Authorization', 'X-XSRF-TOKEN', 'X-Requested-With', 'Idempotency-Key', 'X-Request-Id',
    ],

    'exposed_headers' => ['X-Request-Id', 'Retry-After', 'Idempotent-Replayed'],

    'max_age' => 600,

    'supports_credentials' => true,
];
