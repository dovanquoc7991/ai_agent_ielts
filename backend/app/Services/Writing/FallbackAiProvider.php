<?php

namespace App\Services\Writing;

use Illuminate\Support\Facades\Log;

/**
 * The active provider with a second one behind it: used when the primary is not configured or fails with a retryable
 * error (timeout, rate limit, 5xx, invalid output). Permanent errors (rejected key, blocked content) are not retried on
 * the second vendor. `name()`/`model()` report the provider that actually produced the result.
 */
class FallbackAiProvider implements AiEvaluationProvider
{
    private AiEvaluationProvider $used;

    public function __construct(private readonly AiEvaluationProvider $primary, private readonly AiEvaluationProvider $secondary)
    {
        $this->used = $primary;
    }

    public function name(): string
    {
        return $this->used->name();
    }

    public function model(): string
    {
        return $this->used->model();
    }

    public function isConfigured(): bool
    {
        return $this->primary->isConfigured() || $this->secondary->isConfigured();
    }

    public function evaluate(array $input): array
    {
        if (! $this->primary->isConfigured()) {
            $this->used = $this->secondary;

            return $this->secondary->evaluate($input);
        }
        $this->used = $this->primary;
        try {
            return $this->primary->evaluate($input);
        } catch (AiProviderException $e) {
            if (! $e->retryable || ! $this->secondary->isConfigured()) {
                throw $e;
            }
            Log::info('writing_ai_fallback', ['from' => $this->primary->name(), 'to' => $this->secondary->name(), 'code' => $e->errorCode]);
            $this->used = $this->secondary;

            return $this->secondary->evaluate($input);
        }
    }
}
