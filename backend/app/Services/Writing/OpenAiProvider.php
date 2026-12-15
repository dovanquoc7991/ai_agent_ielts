<?php

namespace App\Services\Writing;

/** OpenAI Chat Completions with JSON-object output. */
class OpenAiProvider extends HttpAiProvider
{
    public function name(): string
    {
        return 'openai';
    }

    protected function url(string $baseUrl, string $model): string
    {
        return $baseUrl.'/chat/completions';
    }

    protected function headers(string $apiKey): array
    {
        return $apiKey === '' ? [] : ['Authorization' => 'Bearer '.$apiKey];
    }

    protected function body(string $model, string $system, string $user, bool $ping): array
    {
        $messages = array_values(array_filter([
            $system === '' ? null : ['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => $user],
        ]));
        $body = ['model' => $model, 'messages' => $messages];

        return $ping ? $body : $body + ['response_format' => ['type' => 'json_object']];
    }

    protected function text(array $json): ?string
    {
        $text = data_get($json, 'choices.0.message.content');

        return is_string($text) ? $text : null;
    }

    protected function blocked(array $json): bool
    {
        return data_get($json, 'choices.0.finish_reason') === 'content_filter' || data_get($json, 'choices.0.message.refusal') !== null;
    }
}
