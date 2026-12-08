<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Enums\VocabRating;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/reviews: structural validation only; unknown or foreign words are rejected per event by the service. */
class SubmitReviewsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'events' => ['required', 'array', 'min:1', 'max:'.(int) config('vocabulary.daily.max_events_per_request', 100)],
            'events.*' => ['required', 'array'],
            'events.*.client_event_id' => ['required', 'string', 'ulid'],
            'events.*.user_word_id' => ['required', 'string', 'size:26'],
            'events.*.rating' => ['required', 'string', Rule::enum(VocabRating::class)],
            'events.*.client_reviewed_at' => ['nullable', 'date'],
            'events.*.latency_ms' => ['nullable', 'integer', 'min:0', 'max:3600000'],
        ];
    }
}
