<?php

return [
    /*
    | Payment providers. Phase 1 has NO real gateway: `manual` (bank transfer, confirmed by an admin) and `test`
    | (clearly labelled simulation). No credentials are ever invented; real gateways add their own keys later.
    */
    'default' => env('PAYMENTS_DEFAULT_PROVIDER', 'manual'),

    'providers' => [
        'manual' => [
            'enabled' => (bool) env('PAYMENTS_MANUAL_ENABLED', true),
        ],
        'test' => [
            // Hard-blocked when app.env is production, whatever this flag says.
            'enabled' => (bool) env('PAYMENTS_TEST_PROVIDER_ENABLED', false),
            // HMAC secret for POST /api/v1/webhooks/payments/test. Unset = webhook endpoint disabled.
            'webhook_secret' => env('PAYMENTS_TEST_WEBHOOK_SECRET'),
        ],
    ],

    // Max clock skew (seconds) accepted for the X-Webhook-Timestamp header.
    'webhook_tolerance' => (int) env('PAYMENTS_WEBHOOK_TOLERANCE', 300),
];
