<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // ADR-011: Cloudflare Turnstile on the contact form. No secret = token not required (local dev/tests only).
    'turnstile' => [
        'site_key' => env('TURNSTILE_SITE_KEY'),
        'secret' => env('TURNSTILE_SECRET_KEY'),
    ],

    // ADR-012: Google / Facebook sign-in (Laravel Socialite). A provider is enabled only when both the id and
    // the secret are set. The `redirect` values are placeholders: SocialAuthController always sets the absolute
    // callback {APP_URL}/api/v1/auth/{provider}/callback (never derived from the request Host header).
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => '/api/v1/auth/google/callback',
    ],

    'facebook' => [
        'client_id' => env('FACEBOOK_CLIENT_ID'),
        'client_secret' => env('FACEBOOK_CLIENT_SECRET'),
        'redirect' => '/api/v1/auth/facebook/callback',
    ],

    // Sprint 10: Google Gemini (free tier) for Writing evaluation, behind App\Services\Writing\AiEvaluationProvider.
    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-2.5-flash'),
        'base_url' => env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
        'timeout' => (int) env('GEMINI_TIMEOUT', 45),
        'connect_timeout' => (int) env('GEMINI_CONNECT_TIMEOUT', 10),
    ],

    // Other Writing evaluation providers (all optional; an admin can set the key/model/base URL in the back office).
    'openai' => [
        'key' => env('WRITING_AI_OPENAI_API_KEY'),
        'model' => env('WRITING_AI_OPENAI_MODEL', 'gpt-4o-mini'),
        'base_url' => env('WRITING_AI_OPENAI_BASE_URL', 'https://api.openai.com/v1'),
    ],
    'anthropic' => [
        'key' => env('WRITING_AI_ANTHROPIC_API_KEY'),
        'model' => env('WRITING_AI_ANTHROPIC_MODEL', 'claude-sonnet-4-5'),
        'base_url' => env('WRITING_AI_ANTHROPIC_BASE_URL', 'https://api.anthropic.com/v1'),
    ],
    'openai_compatible' => [
        'key' => env('WRITING_AI_OPENAI_COMPATIBLE_API_KEY'),
        'model' => env('WRITING_AI_OPENAI_COMPATIBLE_MODEL'),
        'base_url' => env('WRITING_AI_OPENAI_COMPATIBLE_BASE_URL'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
