<?php

return [
    // Absolute origin of the SPA, used for sitemap URLs. No trailing slash.
    'frontend_url' => rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/'),
    // Optional support inbox for contact-form notifications. Never defaulted.
    'support_address' => env('MAIL_SUPPORT_ADDRESS'),
    // Static public SPA routes included in the sitemap.
    // Max logo upload size in KB (admin website settings).
    'logo_max_kb' => (int) env('LOGO_MAX_KB', 2048),
    'static_routes' => ['/', '/packages', '/faq', '/contact'],
];
