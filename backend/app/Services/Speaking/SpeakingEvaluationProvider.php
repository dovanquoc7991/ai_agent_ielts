<?php

namespace App\Services\Speaking;

use App\Models\SpeakingRecording;

/**
 * Extension point for AI evaluation of Speaking (DEFERRED, Sprint 11). Audio transcription is a separate capability
 * that the shared AI layer (App\Services\Writing\AiEvaluationProvider, text only) does not have, so nothing implements
 * or binds this interface and no audio or transcript is sent anywhere. `exam.speaking.ai_enabled` stays false.
 *
 * A later implementation must: require the user's explicit consent (SCORING_AND_ANALYTICS section 7), prefer a
 * transcript over raw audio, return `['criteria' => [fluency_coherence, lexical_resource, grammatical_range,
 * pronunciation], 'feedback' => string]` stored as an AI/ESTIMATED scoring record, and never log audio or transcripts.
 */
interface SpeakingEvaluationProvider
{
    /** @return array{criteria: array<string, float>, feedback: string} */
    public function evaluate(SpeakingRecording $recording, string $language): array;
}
