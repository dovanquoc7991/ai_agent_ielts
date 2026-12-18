<?php

namespace App\Services\Writing;

/**
 * Any service that speaks the OpenAI Chat Completions protocol (self-hosted or another vendor) at an admin-set base URL.
 * The API key is optional, and `response_format` is not sent because not every server supports it: the prompt asks for JSON.
 */
class OpenAiCompatibleProvider extends OpenAiProvider
{
    public function name(): string
    {
        return 'openai_compatible';
    }

    protected function needsKey(): bool
    {
        return false;
    }

    protected function tokenLimitField(): string
    {
        return 'max_tokens'; // the widely supported name; `max_completion_tokens` is OpenAI-specific
    }

    protected function rubricOptions(): array
    {
        return ['temperature' => 0.2];
    }
}
