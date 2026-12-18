<?php

/*
 * Catalog of AI providers and the models an admin can pick from (back office "AI settings"). Advisory data: edit the
 * lists when a vendor adds or retires a model; no code change is needed. A provider with `custom` => true (any service
 * speaking the OpenAI Chat Completions protocol) takes a free-text model and its own base URL instead of a list.
 * The default model/base URL/key of each provider come from config/services.php.
 */
return [
    'providers' => [
        'gemini' => [
            'label' => 'Google Gemini',
            'custom' => false,
            'models' => [
                ['id' => 'gemini-2.5-flash-lite', 'label' => 'Gemini 2.5 Flash-Lite', 'note' => 'Cheapest and fastest'],
                ['id' => 'gemini-2.5-flash', 'label' => 'Gemini 2.5 Flash', 'note' => 'Balanced speed and quality (default)'],
                ['id' => 'gemini-2.5-pro', 'label' => 'Gemini 2.5 Pro', 'note' => 'Strongest, slower, higher cost'],
            ],
        ],
        'openai' => [
            'label' => 'OpenAI',
            'custom' => false,
            'models' => [
                ['id' => 'gpt-4o-mini', 'label' => 'GPT-4o mini', 'note' => 'Cheap and fast (default)'],
                ['id' => 'gpt-4.1-mini', 'label' => 'GPT-4.1 mini', 'note' => 'Cheap, better instruction following'],
                ['id' => 'gpt-4.1', 'label' => 'GPT-4.1', 'note' => 'Stronger, higher cost'],
                ['id' => 'gpt-4o', 'label' => 'GPT-4o', 'note' => 'Strong general model'],
            ],
        ],
        'anthropic' => [
            'label' => 'Anthropic Claude',
            'custom' => false,
            'models' => [
                ['id' => 'claude-haiku-4-5', 'label' => 'Claude Haiku 4.5', 'note' => 'Cheapest and fastest'],
                ['id' => 'claude-sonnet-4-5', 'label' => 'Claude Sonnet 4.5', 'note' => 'Balanced (default)'],
                ['id' => 'claude-opus-4-5', 'label' => 'Claude Opus 4.5', 'note' => 'Strongest, highest cost'],
            ],
        ],
        'openai_compatible' => [
            'label' => 'OpenAI-compatible service',
            'custom' => true,
            'models' => [],
        ],
    ],
];
