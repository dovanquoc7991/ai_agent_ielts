<?php

namespace App\Jobs;

use App\Services\Writing\AiProviderException;
use App\Services\Writing\WritingEvaluationService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** One AI evaluation of one Writing task. Carries only the scoring record id: no essay text, no personal data. */
class EvaluateWritingJob implements ShouldQueue
{
    use Queueable;

    public int $tries;

    public int $timeout;

    public function __construct(public readonly int $recordId)
    {
        $this->tries = (int) config('exam.writing.ai.job_tries');
        $this->timeout = (int) config('exam.writing.ai.job_timeout');
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return array_map('intval', (array) config('exam.writing.ai.job_backoff'));
    }

    public function handle(WritingEvaluationService $service): void
    {
        $service->process($this->recordId);
    }

    /** Last try failed (or the worker timed out): the record becomes FAILED and the student can retry. */
    public function failed(?Throwable $e): void
    {
        app(WritingEvaluationService::class)->markFailed($this->recordId, $e instanceof AiProviderException ? $e->errorCode : 'job_failed');
    }
}
