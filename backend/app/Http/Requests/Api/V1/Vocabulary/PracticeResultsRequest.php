<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use Illuminate\Foundation\Http\FormRequest;

/** POST /vocabulary/practice-results: the outcome of each own word at the end of a practice round. */
class PracticeResultsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'results' => ['required', 'array', 'min:1', 'max:'.(int) config('vocabulary.daily.max_events_per_request', 100)],
            'results.*' => ['required', 'array'],
            'results.*.client_event_id' => ['required', 'string', 'ulid'],
            // a deck word the learner has not saved is named by its bank id instead
            'results.*.user_word_id' => ['required_without:results.*.word_id', 'string', 'size:26'],
            'results.*.word_id' => ['required_without:results.*.user_word_id', 'string', 'size:26'],
            'results.*.correct' => ['required', 'boolean'],
        ];
    }
}
