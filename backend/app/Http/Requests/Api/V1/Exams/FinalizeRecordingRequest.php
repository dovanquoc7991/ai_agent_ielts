<?php

namespace App\Http\Requests\Api\V1\Exams;

use Illuminate\Foundation\Http\FormRequest;

/** Finalize a take: what the client believes it sent, verified against the stored segments. */
class FinalizeRecordingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'segment_count' => ['required', 'integer', 'min:1', 'max:'.(int) config('exam.recordings.max_segments')],
            'total_bytes' => ['required', 'integer', 'min:1', 'max:'.(int) config('exam.recordings.max_total_bytes')],
            'duration_ms' => ['required', 'integer', 'min:1', 'max:'.(int) config('exam.recordings.max_duration_ms')],
            'sha256' => ['nullable', 'string', 'regex:/^[A-Fa-f0-9]{64}$/'],
        ];
    }
}
