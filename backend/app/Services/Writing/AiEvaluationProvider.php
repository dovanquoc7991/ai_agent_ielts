<?php

namespace App\Services\Writing;

/** Thin boundary to the external AI service (selected by `exam.writing.ai.provider`). */
interface AiEvaluationProvider
{
    public function name(): string;

    public function model(): string;

    /** False when the provider cannot be called (for example a missing API key). */
    public function isConfigured(): bool;

    /**
     * Text-only input: no name, email or ids. The result is UNTRUSTED and validated by the caller.
     *
     * @param  array{task_type: string, task_prompt: string, essay: string, language: string, min_words: int}  $input
     * @return array<string, mixed> decoded `{criteria: {...}, feedback: string}`
     *
     * @throws AiProviderException
     */
    public function evaluate(array $input): array;
}
