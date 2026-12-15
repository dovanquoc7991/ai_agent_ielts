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

    public function isConfigured(): bool
    {
        return $this->setting('model') !== '' && $this->setting('base_url') !== '';
    }

    protected function body(string $model, string $system, string $user, bool $ping): array
    {
        $body = parent::body($model, $system, $user, true);

        return $ping ? $body : $body + ['temperature' => 0.2];
    }
}
