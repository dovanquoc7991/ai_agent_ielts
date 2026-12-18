<?php

namespace App\Services\Writing;

/** Offline provider for tests and local demos. Tests bind an instance and set `$response` or `$failWith`. */
class FakeAiProvider implements AiEvaluationProvider
{
    /** @var list<array<string, mixed>> inputs received, so tests can assert what would be sent */
    public array $received = [];

    public ?AiProviderException $failWith = null;

    /** @var array<string, mixed>|null */
    public ?array $response = null;

    public function name(): string
    {
        return 'fake';
    }

    public function model(): string
    {
        return 'fake-1';
    }

    public function isConfigured(): bool
    {
        return true;
    }

    public function evaluate(array $input): array
    {
        $this->received[] = $input;
        if ($this->failWith !== null) {
            throw $this->failWith;
        }

        return $this->response ?? [
            'criteria' => ['task_response' => 6.5, 'coherence_cohesion' => 6.0, 'lexical_resource' => 6.5, 'grammatical_range' => 6.0],
            'feedback' => $input['language'] === 'vi' ? 'Nhan xet mau.' : 'Sample feedback.',
        ];
    }

    /** Admin playground stand-in: a canned reply (no call is made). */
    public function generate(string $prompt, ?string $model = null, ?int $maxTokens = null): string
    {
        return 'Fake provider reply: no external AI service was called.';
    }
}
