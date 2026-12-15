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

    protected function body(string $model, string $system, string $user, bool $ping): array
    {
        $body = ['contents' => [['role' => 'user', 'parts' => [['text' => $user]]]]];
        if ($ping) {
            return $body + ['generationConfig' => ['maxOutputTokens' => 8, 'temperature' => 0]];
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
