<?php

return [
    // Local/testing seed only. Read via config so it works with a cached config.
    'seed_admin_email' => env('ADMIN_EMAIL'),
    'seed_admin_password' => env('ADMIN_PASSWORD'),
    'seed_demo_customer_email' => env('DEMO_CUSTOMER_EMAIL'),
    'seed_demo_customer_password' => env('DEMO_CUSTOMER_PASSWORD'),
];
