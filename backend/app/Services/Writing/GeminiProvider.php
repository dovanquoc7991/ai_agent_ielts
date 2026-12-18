<?php

namespace App\Services\Writing;

/** Google Gemini (generateContent, structured JSON output). */
class GeminiProvider extends HttpAiProvider
{
    public function name(): string
    {
        return 'gemini';
    }

    protected function url(string $baseUrl, string $model): string
    {
        return $baseUrl.'/models/'.$model.':generateContent';
    }

    protected function headers(string $apiKey): array
    {
        return ['x-goog-api-key' => $apiKey];
    }

    /** Pages through GET /models and keeps the models that support generateContent (without the `models/` prefix). */
    public function listModels(): array
    {
        if ($this->apiKeys() === [] || $this->setting('base_url') === '') {
            throw new AiProviderException('provider_not_configured', false);
        }
        $baseUrl = $this->safeBaseUrl();
        $ids = [];
        $token = null;
        for ($page = 0; $page < 5; $page++) {
            $query = ['pageSize' => 100] + ($token === null ? [] : ['pageToken' => $token]);
            $json = $this->call(fn ($http) => $http->get($baseUrl.'/models', $query));
            foreach ((array) ($json['models'] ?? []) as $model) {
                $name = $model['name'] ?? null;
                if (is_string($name) && in_array('generateContent', (array) ($model['supportedGenerationMethods'] ?? []), true)) {
                    $ids[] = preg_replace('#^models/#', '', $name);
                }
            }
            $token = $json['nextPageToken'] ?? null;
            if (! is_string($token) || $token === '') {
                break;
            }
        }

        return $ids;
    }

    protected function body(string $model, string $system, string $user, ?int $maxTokens): array
    {
        $body = ['contents' => [['role' => 'user', 'parts' => [['text' => $user]]]]];
        if ($maxTokens !== null) {
            return $body + ['generationConfig' => ['maxOutputTokens' => $maxTokens]];
        }
        $number = ['type' => 'NUMBER'];

        return $body + [
            'systemInstruction' => ['parts' => [['text' => $system]]],
            'generationConfig' => [
                'temperature' => 0.2,
                'responseMimeType' => 'application/json',
                'responseSchema' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'criteria' => [
                            'type' => 'OBJECT',
                            'properties' => array_fill_keys(WritingRubric::CRITERIA, $number),
                            'required' => WritingRubric::CRITERIA,
                        ],
                        'feedback' => ['type' => 'STRING'],
                    ],
                    'required' => ['criteria', 'feedback'],
                ],
            ],
        ];
    }

    protected function text(array $json): ?string
    {
        $text = data_get($json, 'candidates.0.content.parts.0.text');

        return is_string($text) ? $text : null;
    }

    protected function blocked(array $json): bool
    {
        return data_get($json, 'promptFeedback.blockReason') !== null || data_get($json, 'candidates.0.finishReason') === 'SAFETY';
    }
}
