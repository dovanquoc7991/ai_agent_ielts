<?php

namespace App\Services\Writing;

/** Anthropic Claude (Messages API). The reply is JSON by instruction (no JSON mode), validated by the caller. */
class AnthropicProvider extends HttpAiProvider
{
    private const VERSION = '2023-06-01';

    public function name(): string
    {
        return 'anthropic';
    }

    protected function url(string $baseUrl, string $model): string
    {
        return $baseUrl.'/messages';
    }

    protected function headers(string $apiKey): array
    {
        return ['x-api-key' => $apiKey, 'anthropic-version' => self::VERSION];
    }

    protected function modelsQuery(): array
    {
        return ['limit' => 100];
    }

    protected function body(string $model, string $system, string $user, ?int $maxTokens): array
    {
        $body = ['model' => $model, 'max_tokens' => $maxTokens ?? 2048, 'messages' => [['role' => 'user', 'content' => $user]]];

        return $maxTokens !== null ? $body : $body + ['system' => $system, 'temperature' => 0.2];
    }

    protected function text(array $json): ?string
    {
        foreach ((array) ($json['content'] ?? []) as $block) {
            if (($block['type'] ?? null) === 'text' && is_string($block['text'] ?? null)) {
                return $block['text'];
            }
        }

        return null;
    }

    protected function blocked(array $json): bool
    {
        return ($json['stop_reason'] ?? null) === 'refusal';
    }
}
