<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],
    'openai' => [
        'key' => env('OPENAI_API_KEY'),
    ],
    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'key_2' => env('GEMINI_API_KEY_2'),
        'key_3' => env('GEMINI_API_KEY_3'),
        'transcription_model' => env('GEMINI_TRANSCRIPTION_MODEL', 'gemini-2.5-flash'),
    ],

    'google_classroom' => [
        'client_id' => env('GOOGLE_CLASSROOM_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLASSROOM_CLIENT_SECRET'),
        'redirect_uri' => env('GOOGLE_CLASSROOM_REDIRECT_URI'),
        'frontend_url' => env('FRONTEND_URL', env('APP_URL')),
        'scopes' => array_filter(array_map('trim', explode(' ', env('GOOGLE_CLASSROOM_SCOPES', implode(' ', [
            'https://www.googleapis.com/auth/classroom.courses.readonly',
            'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
            'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
            'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
        ]))))),
    ],



];
