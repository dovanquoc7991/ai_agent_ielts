<?php

namespace App\Http\Requests\Api\V1\Exams;

use Illuminate\Foundation\Http\FormRequest;

/** Create a Speaking take: the question, a client-generated UUID (idempotency key) and the recorder's MIME type. */
class CreateRecordingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'question_id' => ['required', 'string', 'size:26'],
            'client_recording_id' => ['required', 'uuid'],
            'mime_type' => ['required', 'string', 'max:100', 'regex:/^audio\/(webm|ogg|mp4)(;\s*codecs=[A-Za-z0-9.,"\' -]{1,60})?$/i'],
        ];
    }
}
