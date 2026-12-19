<?php

namespace App\Services\Vocabulary;

use RuntimeException;

/**
 * Raised when the AI provider is not configured, every key failed, or the
 * returned content is unusable. Controllers map it to HTTP 503.
 */
class VocabularyAiException extends RuntimeException
{
}
